import "server-only";
import { createHash } from "node:crypto";
import { renderPage } from "@/render";
import { isRoutineIcon, type RoutineIcon } from "@/render/routine-icons";
import type { Clock, RoutineData } from "@/render/types";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Kids' routine chart (2026-10-07). A routine shows on the frame only during its window on its
 * days (quiet hours don't hide it); the frame jumps to it once when the window starts. Steps are
 * ticked from the phone; ticks are per local date, so every day starts fresh.
 */
export type RoutineStep = { icon: RoutineIcon; label: string };
export type Routine = { id: string; user_id: string; name: string; child_name: string | null; start_time: string; end_time: string; days: number[]; steps: RoutineStep[]; position: number };

export const MAX_STEPS = 8;
export const MAX_ROUTINES = 6;

export const TEMPLATES: Record<"morning" | "bedtime", Omit<Routine, "id" | "user_id" | "position">> = {
  morning: {
    name: "Morning",
    child_name: null,
    start_time: "07:00",
    end_time: "08:30",
    days: [1, 2, 3, 4, 5],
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
  const { data } = await createAdminClient().from("routines").select("id, user_id, name, child_name, start_time, end_time, days, steps, position").eq("user_id", userId).order("position").order("created_at");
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
export async function jumpToRoutine(userId: string, r: Routine, timeZone: string) {
  const tag = `${r.id}:${localParts(timeZone).date}`;
  const { error } = await createAdminClient()
    .from("devices")
    .update({ push_requested_at: new Date().toISOString(), push_page: "routine", routine_pushed: tag })
    .eq("user_id", userId)
    .or(`routine_pushed.is.null,routine_pushed.neq."${tag}"`);
  if (error) console.error("routine jump failed:", error.message);
}
