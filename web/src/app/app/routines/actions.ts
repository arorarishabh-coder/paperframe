"use server";

import { revalidatePath } from "next/cache";
import { attempt, requireUser, UserError } from "@/lib/auth";
import { queueRender } from "@/lib/data/queue-render";
import { cleanNoteText } from "@/lib/notes-text";
import { cleanSteps, listRoutines, localParts, MAX_ROUTINES, redrawRoutineNow, TEMPLATES, type Routine } from "@/lib/routines";
import { ensureSettings } from "@/lib/settings";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const checkId = (id: unknown) => {
  if (typeof id !== "string" || !UUID.test(id)) throw new UserError("Unknown routine.");
  return id;
};
const clockFor = (timeZone: string) => {
  const d = new Date();
  const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone, ...o }).format(d);
  return { time: f({ hour: "numeric", minute: "2-digit" }).replace(/\s?[AP]M$/, ""), ampm: f({ hour: "numeric" }).slice(-2), date: f({ month: "long", day: "numeric", year: "numeric" }), weekday: f({ weekday: "long" }), shortDate: f({ weekday: "long", month: "long", day: "numeric" }) };
};

export async function addRoutine(kind: unknown) {
  return attempt(async () => {
    if (kind !== "morning" && kind !== "bedtime") throw new UserError("Pick a routine.");
    const { supabase, user } = await requireUser();
    const have = await listRoutines(user.id);
    if (have.length >= MAX_ROUTINES) throw new UserError(`Up to ${MAX_ROUTINES} routines.`);
    const { error } = await supabase.from("routines").insert({ ...TEMPLATES[kind], user_id: user.id, position: have.length });
    if (error) throw new Error(error.message);
    queueRender(user.id);
    revalidatePath("/app/routines");
  });
}

export type RoutineInput = { name: string; child_name: string; start_time: string; end_time: string; days: number[]; steps: { icon: string; label: string }[]; child_age: number | null; results_time: string | null; ai_messages: boolean };

export async function saveRoutine(id: unknown, input: RoutineInput) {
  return attempt(async () => {
    const rid = checkId(id);
    const name = cleanNoteText(input?.name, 30);
    if (!name) throw new UserError("Give the routine a name, like Bedtime.");
    const child = cleanNoteText(input?.child_name, 30) || null;
    if (!TIME.test(String(input?.start_time)) || !TIME.test(String(input?.end_time))) throw new UserError("Pick a start and end time.");
    if (input.end_time <= input.start_time) throw new UserError("The end time must be after the start time (same day).");
    const days = [...new Set((Array.isArray(input?.days) ? input.days : []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
    if (!days.length) throw new UserError("Pick at least one day.");
    const steps = cleanSteps(input?.steps?.map((s) => ({ icon: s.icon, label: cleanNoteText(s.label, 18) })));
    if (!steps.length) throw new UserError("Add at least one step.");
    const age = input?.child_age == null ? null : Number.isInteger(input.child_age) && input.child_age >= 2 && input.child_age <= 10 ? input.child_age : undefined;
    if (age === undefined) throw new UserError("Pick an age from 2 to 10 (or leave it blank).");
    const resultsTime = input?.results_time == null || input.results_time === "" ? null : TIME.test(String(input.results_time)) ? input.results_time : undefined;
    if (resultsTime === undefined) throw new UserError("Pick when the results show (or turn them off).");
    if (resultsTime && resultsTime >= input.start_time && resultsTime < input.end_time) throw new UserError("Results show after the routine ends (or before it starts), not during it.");
    if (resultsTime && resultsTime.slice(0, 5) > "23:00") throw new UserError("Pick a results time by 11 PM.");
    const { supabase, user } = await requireUser();
    const { data, error } = await supabase
      .from("routines")
      .update({ name, child_name: child, start_time: input.start_time, end_time: input.end_time, days, steps, child_age: age, results_time: resultsTime, ai_messages: input?.ai_messages === true })
      .eq("id", rid)
      .select("id");
    if (error || !data?.length) throw new UserError("Couldn't save that routine.");
    queueRender(user.id);
    revalidatePath("/app/routines");
  });
}

export async function deleteRoutine(id: unknown) {
  return attempt(async () => {
    const rid = checkId(id);
    const { supabase, user } = await requireUser();
    const { error } = await supabase.from("routines").delete().eq("id", rid);
    if (error) throw new Error(error.message);
    queueRender(user.id);
    revalidatePath("/app/routines");
  });
}

/** Tick or untick a step for today; the frame shows it at its next check-in (seconds while this screen is open). */
export async function toggleStep(id: unknown, step: unknown) {
  return attempt(async () => {
    const rid = checkId(id);
    if (!Number.isInteger(step) || (step as number) < 0 || (step as number) > 7) throw new UserError("Unknown step.");
    const { supabase, user } = await requireUser();
    const settings = await ensureSettings(user.id);
    const routine = (await listRoutines(user.id)).find((r) => r.id === rid) as Routine | undefined;
    if (!routine || (step as number) >= routine.steps.length) throw new UserError("Unknown step.");
    const today = localParts(settings.timezone).date;
    // One atomic statement (0044): quick taps or two phones never lose a tick.
    const { data, error } = await supabase.rpc("toggle_routine_step", { p_routine: rid, p_day: today, p_step: step as number });
    if (error) throw new Error(error.message);
    const done = ((data as number[] | null) ?? []).filter((n) => n < routine.steps.length).sort();
    await redrawRoutineNow(user.id, routine, settings.timezone, clockFor(settings.timezone)).catch((e) => console.error("routine redraw failed:", e));
    return { done };
  });
}
