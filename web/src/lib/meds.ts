import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { localParts } from "@/lib/routines";

/**
 * Medicines & vitamins for the whole family (user ask 2026-11-15). The frame shows today's plan,
 * drawn once a day; doses are ticked in the app. Health data: owner-only, never sent to AI and
 * never shown on family links.
 */
export const SLOTS = ["morning", "midday", "evening", "bedtime"] as const;
export type Slot = (typeof SLOTS)[number];
export const SLOT_LABELS: Record<Slot, string> = { morning: "Morning", midday: "Midday", evening: "Evening", bedtime: "Bedtime" };
export const MAX_MEDS = 30;
export const MAX_PEOPLE = 8;

export type Med = { id: string; person: string; name: string; dose: string | null; slots: Slot[]; days: number[]; note: string | null; position: number; created_at: string };
export type Dose = { med_id: string; day: string; slot: Slot };

export async function listMeds(userId: string): Promise<Med[]> {
  const { data } = await createAdminClient()
    .from("meds")
    .select("id, person, name, dose, slots, days, note, position, created_at")
    .eq("user_id", userId)
    .order("position")
    .order("created_at");
  return ((data ?? []) as Med[]).map((m) => ({ ...m, slots: SLOTS.filter((s) => m.slots.includes(s)) }));
}

export async function dosesBetween(userId: string, from: string, to: string): Promise<Dose[]> {
  const { data } = await createAdminClient().from("med_doses").select("med_id, day, slot").eq("user_id", userId).gte("day", from).lte("day", to);
  return (data ?? []) as Dose[];
}

/** People in the order their first medicine appears. */
export function peopleOf(meds: Med[]): string[] {
  return [...new Set(meds.map((m) => m.person))];
}

/** "2026-11-15" → the day before / weekday (0 = Sunday), with no time-zone surprises. */
export function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}
export const weekdayOf = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();

export const scheduledOn = (m: Med, day: string) => m.days.includes(weekdayOf(day));

/** Local date a medicine was added, so it isn't "missed" on days before it existed. */
export const addedOn = (m: Med, timeZone: string) => localParts(timeZone, new Date(m.created_at)).date;

/**
 * Yesterday at a glance for the frame: null when nothing was due (or everything was added since),
 * else how many doses were due and which weren't ticked.
 */
export function yesterdaySummary(meds: Med[], doses: Dose[], today: string, timeZone: string) {
  const day = addDays(today, -1);
  const due = meds.filter((m) => scheduledOn(m, day) && addedOn(m, timeZone) <= day).flatMap((m) => m.slots.map((slot) => ({ m, slot })));
  if (!due.length) return null;
  const taken = new Set(doses.filter((d) => d.day === day).map((d) => `${d.med_id}/${d.slot}`));
  const missed = due.filter(({ m, slot }) => !taken.has(`${m.id}/${slot}`));
  return { due: due.length, missed: missed.map(({ m, slot }) => ({ person: m.person, name: m.name, slot })) };
}
