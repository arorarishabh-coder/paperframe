import "server-only";
import { createHash } from "node:crypto";
import { renderPage } from "@/render";
import { isRoutineIcon, type RoutineIcon } from "@/render/routine-icons";
import type { Clock, RoutineData } from "@/render/types";
import { createAdminClient } from "@/lib/supabase/admin";
import { kidMessage } from "@/lib/data/ai";
import { bandOf, bankMessage, kidSafe } from "@/lib/routine-messages";
import { wakeFrames } from "@/lib/device/wake";

/**
 * Kids' routine chart (2026-10-07). A routine shows on the frame only during its window on its
 * days (quiet hours don't hide it); the frame jumps to it once when the window starts. Steps are
 * ticked from the phone; ticks are per local date, so every day starts fresh.
 */
export type RoutineStep = { icon: RoutineIcon; label: string };
export type Routine = { id: string; user_id: string; name: string; child_name: string | null; start_time: string; end_time: string; days: number[]; steps: RoutineStep[]; position: number; child_age: number | null; results_time: string | null; ai_messages: boolean };

export const MAX_STEPS = 8;
export const MAX_ROUTINES = 6;

export const TEMPLATES: Record<"morning" | "bedtime", Omit<Routine, "id" | "user_id" | "position">> = {
  morning: {
    name: "Morning",
    child_name: null,
    start_time: "07:00",
    end_time: "08:30",
    days: [1, 2, 3, 4, 5],
    child_age: null,
    results_time: null, // results page: opt-in (a new frame behaviour)
    ai_messages: false, // AI: opt-in
    steps: [
      { icon: "sun", label: "Wake up" },
      { icon: "potty", label: "Potty" },
      { icon: "teeth", label: "Brush teeth" },
      { icon: "dress", label: "Get dressed" },
      { icon: "breakfast", label: "Breakfast" },
      { icon: "shoes", label: "Shoes on" },
      { icon: "backpack", label: "Backpack" },
    ],
  },
  bedtime: {
    name: "Bedtime",
    child_name: null,
    start_time: "19:00",
    end_time: "20:30",
    days: [0, 1, 2, 3, 4, 5, 6],
    child_age: null,
    results_time: null, // opt-in; when switched on it defaults to 6:30 the next morning
    ai_messages: false,
    steps: [
      { icon: "bath", label: "Bath time" },
      { icon: "pyjamas", label: "Pyjamas" },
      { icon: "teeth", label: "Brush teeth" },
      { icon: "potty", label: "Potty" },
      { icon: "tidy", label: "Tidy toys" },
      { icon: "story", label: "Story time" },
      { icon: "bed", label: "Bed" },
    ],
  },
};

/** Local "HH:MM", date and weekday (0 = Sunday) in the owner's time zone. */
export function localParts(timeZone: string, at = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short" })
      .formatToParts(at)
      .map((x) => [x.type, x.value]),
  );
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday);
  return { hhmm: `${p.hour}:${p.minute}`, date: `${p.year}-${p.month}-${p.day}`, weekday: wd };
}

const hhmm = (t: string) => t.slice(0, 5);
const twelve = (t: string) => {
  const [h, m] = hhmm(t).split(":").map(Number);
  return { text: `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")}`, ampm: h < 12 ? "AM" : "PM" };
};
/** "7:00 – 8:30 PM" (or "11:30 AM – 1:00 PM" across noon). */
export function windowLabel(r: Pick<Routine, "start_time" | "end_time">) {
  const a = twelve(r.start_time);
  const b = twelve(r.end_time);
  return a.ampm === b.ampm ? `${a.text} – ${b.text} ${b.ampm}` : `${a.text} ${a.ampm} – ${b.text} ${b.ampm}`;
}

export const cleanSteps = (raw: unknown): RoutineStep[] =>
  (Array.isArray(raw) ? raw : [])
    .filter((s): s is { icon: unknown; label: unknown } => !!s && typeof s === "object")
    .filter((s) => isRoutineIcon(s.icon) && typeof s.label === "string" && s.label.trim().length > 0)
    .slice(0, MAX_STEPS)
    .map((s) => ({ icon: s.icon as RoutineIcon, label: (s.label as string).trim().slice(0, 18) }));

export async function listRoutines(userId: string): Promise<Routine[]> {
  const { data } = await createAdminClient().from("routines").select("id, user_id, name, child_name, start_time, end_time, days, steps, position, child_age, results_time, ai_messages").eq("user_id", userId).order("position").order("created_at");
  return ((data ?? []) as Routine[]).map((r) => ({ ...r, steps: cleanSteps(r.steps) }));
}

/** The routine whose window is open right now (the first one, if two overlap). */
export function activeRoutine(routines: Routine[], timeZone: string, at = new Date()): Routine | null {
  const now = localParts(timeZone, at);
  return routines.find((r) => r.days.includes(now.weekday) && hhmm(r.start_time) <= now.hhmm && now.hhmm < hhmm(r.end_time) && r.steps.length > 0) ?? null;
}

export async function doneToday(routineId: string, date: string): Promise<number[]> {
  const { data } = await createAdminClient().from("routine_progress").select("done").eq("routine_id", routineId).eq("day", date).maybeSingle();
  return ((data?.done as number[] | undefined) ?? []).filter((n) => Number.isInteger(n));
}

const cheerFor = (r: Routine) => {
  const who = r.child_name ? `, ${r.child_name}` : "";
  return /bed|night|sleep/i.test(r.name) ? `Sweet dreams${who}.` : /morning|school/i.test(r.name) ? `Have a happy day${who}!` : `Great job${who}!`;
};

export function routineData(r: Routine, done: number[], clock: Clock): RoutineData {
  return {
    clock,
    name: r.name,
    child: r.child_name,
    window: windowLabel(r),
    cheer: cheerFor(r),
    steps: r.steps.map((s, i) => ({ icon: s.icon, label: s.label, done: done.includes(i) })),
  };
}

export const ROUTINE_LAYOUT = "l2"; // bump after a chart layout change: open charts redraw
export const routineHash = (r: Routine, done: number[], date: string) =>
  createHash("sha1").update(JSON.stringify({ v: ROUTINE_LAYOUT, r: [r.name, r.child_name, r.start_time, r.end_time, r.steps], done: [...done].sort(), date })).digest("hex");

/**
 * After a tick on the phone: redraw the chart right away (not at the next job run) and ask the
 * frame to show it. Only while the routine's window is open (otherwise it isn't on the frame).
 */
export async function redrawRoutineNow(userId: string, r: Routine, timeZone: string, clock: Clock) {
  const now = localParts(timeZone);
  if (activeRoutine([r], timeZone)?.id !== r.id) return;
  const done = await doneToday(r.id, now.date);
  const db = createAdminClient();
  const { png, etag } = await renderPage({ type: "routine", data: routineData(r, done, clock) });
  const image_path = `${userId}/routine/${r.id}.png`;
  const up = await db.storage.from("renders").upload(image_path, png, { contentType: "image/png", upsert: true });
  if (up.error) throw new Error(`upload ${image_path}: ${up.error.message}`);
  const { error } = await db
    .from("rendered_pages")
    .upsert({ user_id: userId, page: "routine", item_id: r.id, image_path, etag, input_hash: routineHash(r, done, now.date), dirty: false, rendered_at: new Date().toISOString() }, { onConflict: "user_id,page,item_id" });
  if (error) throw new Error(`rendered_pages routine: ${error.message}`);
  // No push: while a routine is on, the frame shows only the chart and redraws it at its next
  // check-in (every 20 s while this screen is open) with a gentle partial refresh, not a flash.
}

/** When a routine's window opens, the frame jumps to its chart once (per routine per day). */
export async function jumpToRoutine(userId: string, r: Routine, timeZone: string, kind: "chart" | "results" = "chart") {
  const tag = `${kind === "results" ? "results-" : ""}${r.id}:${localParts(timeZone).date}`;
  const { data, error } = await createAdminClient()
    .from("devices")
    .update({ push_requested_at: new Date().toISOString(), push_page: "routine", routine_pushed: tag })
    .eq("user_id", userId)
    .or(`routine_pushed.is.null,routine_pushed.neq."${tag}"`)
    .select("id");
  if (error) console.error("routine jump failed:", error.message);
  else if (data?.length) await wakeFrames(data.map((d) => d.id as string)); // only frames that weren't told yet
}

// ---------------------------------------------------------------- results (habit tracker, 2026-10-07)
export const RESULTS_MINUTES = 60;
const addDays = (k: string, n: number) => new Date(Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10) + n)).toISOString().slice(0, 10);
const weekdayOf = (k: string) => new Date(`${k}T12:00:00Z`).getUTCDay();
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/**
 * Which routine's results show right now, and for which day: during [results_time, +60 min) the
 * most recent run of the routine (results set before its start time = the previous day's, e.g.
 * bedtime results the next morning). Only when something was ticked that day.
 */
export function resultsDue(routines: Routine[], timeZone: string, at = new Date()): { routine: Routine; day: string }[] {
  const now = localParts(timeZone, at);
  const nowMin = minutes(now.hhmm);
  return routines.flatMap((r) => {
    if (!r.results_time || !r.steps.length) return [];
    const start = minutes(hhmm(r.results_time));
    if (nowMin < start || nowMin >= start + RESULTS_MINUTES) return [];
    const day = minutes(hhmm(r.results_time)) < minutes(hhmm(r.start_time)) ? addDays(now.date, -1) : now.date;
    return r.days.includes(weekdayOf(day)) ? [{ routine: r, day }] : [];
  });
}

/** This week's stars, Monday to Sunday for the week of `day`: full = every step, part = some, none. */
export type DayState = "full" | "part" | "none" | "off" | "future";
export async function weekStars(r: Routine, day: string): Promise<{ label: string; state: DayState }[]> {
  const offset = (weekdayOf(day) + 6) % 7; // days since Monday
  const monday = addDays(day, -offset);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const { data } = await createAdminClient().from("routine_progress").select("day, done").eq("routine_id", r.id).in("day", days);
  const doneOn = new Map((data ?? []).map((p) => [p.day as string, ((p.done as number[]) ?? []).filter((n) => n < r.steps.length).length]));
  return days.map((d, i) => {
    const n = doneOn.get(d) ?? 0;
    const state: DayState = !r.days.includes(weekdayOf(d)) ? "off" : d > day ? "future" : n >= r.steps.length ? "full" : n > 0 ? "part" : "none";
    return { label: "MTWTFSS"[i], state };
  });
}

/**
 * The day's message, made once and kept (frame and app say the same thing): AI when the routine
 * allows it and Claude answers within the rules, otherwise the vetted bank.
 */
export async function resultsMessage(r: Routine, day: string, done: number[], week: { state: string }[]): Promise<string | null> {
  const band = bandOf(done.length, r.steps.length);
  if (!band) return null;
  const db = createAdminClient();
  // Kept per set of ticked steps: a later tick gets a new message that matches the stars.
  const doneKey = [...done].sort((a, b) => a - b).join(",");
  const { data: kept } = await db.from("routine_messages").select("message, done_key").eq("routine_id", r.id).eq("day", day).maybeSingle();
  if (kept?.message && kept.done_key === doneKey) return kept.message as string;
  const doneSteps = r.steps.filter((_, i) => done.includes(i)).map((s) => s.label);
  // The AI never gets the child's name: not as a field, and not inside a step a parent typed ("Help Ava feed cat").
  const names = new Set((r.child_name ?? "").toLowerCase().split(/\s+/).filter((w) => w.length > 1));
  const bare = (w: string) => w.toLowerCase().replace(/[‘’ʼ]/g, "'").replace(/'s$/, "").replace(/[^\p{L}\p{M}]/gu, "");
  const unnamed = (label: string) => label.split(/\s+/).filter((w) => !names.has(bare(w))).join(" ") || "a step";
  let message: string | null = null;
  let source: "ai" | "bank" = "bank";
  if (r.ai_messages && process.env.ANTHROPIC_API_KEY) {
    try {
      const m = await kidMessage({
        age: r.child_age,
        evening: minutes(hhmm(r.start_time)) >= 16 * 60,
        done: doneSteps.map(unnamed),
        notDone: r.steps.filter((_, i) => !done.includes(i)).map((s) => unnamed(s.label)),
        daysAllDoneThisWeek: week.filter((w) => w.state === "full").length,
      });
      if (kidSafe(m)) {
        message = m;
        source = "ai";
      }
    } catch (e) {
      console.error("kid message (AI) failed, using the bank:", (e as Error).message);
    }
  }
  message ??= bankMessage({ band, name: r.child_name, doneSteps, seed: `${r.id}:${day}:${doneKey}` });
  if (!kidSafe(message, true)) message = bankMessage({ band, name: null, doneSteps: [], seed: "safe" }); // a step label the parent typed tripped the filter
  const { error } = await db.from("routine_messages").upsert({ routine_id: r.id, user_id: r.user_id, day, message, source, done_key: doneKey, created_at: new Date().toISOString() }, { onConflict: "routine_id,day" });
  if (error) console.error("kid message not kept:", error.message);
  return message;
}

export type RoutineResults = { day: string; done: number[]; week: { label: string; state: DayState }[]; message: string };

/** "Last night" / "This morning" / "Tonight" / "Yesterday" / "Today", by the routine's time of day. */
export function resultsWhen(r: Routine, day: string, timeZone: string): string {
  const evening = minutes(hhmm(r.start_time)) >= 16 * 60;
  const today = localParts(timeZone).date;
  if (day === today) return evening ? "Tonight" : minutes(hhmm(r.start_time)) < 12 * 60 ? "This morning" : "Today";
  return evening ? "Last night" : "Yesterday";
}

/** Everything the results page and the app card need, or null when there's nothing to show. */
export async function routineResults(r: Routine, day: string): Promise<RoutineResults | null> {
  const done = (await doneToday(r.id, day)).filter((n) => n < r.steps.length);
  if (!done.length) return null;
  const week = await weekStars(r, day);
  const message = await resultsMessage(r, day, done, week);
  return message ? { day, done, week, message } : null;
}

/** The latest finished run (today once its window has closed, else the previous scheduled day). */
export function lastRunDay(r: Routine, timeZone: string, at = new Date()): string | null {
  const now = localParts(timeZone, at);
  for (let back = 0; back < 8; back++) {
    const day = addDays(now.date, -back);
    if (!r.days.includes(weekdayOf(day))) continue;
    if (back === 0 && now.hhmm < hhmm(r.end_time)) continue;
    return day;
  }
  return null;
}

