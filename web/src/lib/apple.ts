import "server-only";
import { randomBytes } from "node:crypto";
import { hashToken } from "@/lib/device/tokens";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Apple data pushed by an iPhone Shortcut (there is no Apple cloud API). The shortcut sends plain
 * lines, because Shortcuts is clumsy at arithmetic and JSON: the server does all the summing.
 *   sleep_raw:     "START|END|STAGE" per Health sleep sample (ISO 8601 dates; stage as Health names it)
 *   reminders_raw: "TITLE|DUE" per open reminder (DUE may be empty)
 */

export const MAX_LINES = 2000;
const ASLEEP = new Set(["asleep", "core", "deep", "rem", "asleep unspecified", "asleepunspecified", "asleep (unspecified)"]);

type Interval = { start: number; end: number; stage: string };

/** iOS words stages differently across versions ("Core", "Asleep Core", "HKCategoryValueSleepAnalysisAsleepREM"…): match by keyword. */
function normalizeStage(raw: string): string {
  const v = raw.toLowerCase().trim();
  // Some iOS versions give HKCategoryValueSleepAnalysis numbers instead of names.
  const byNumber: Record<string, string> = { "0": "in bed", "1": "asleep", "2": "awake", "3": "core", "4": "deep", "5": "rem" };
  if (v in byNumber) return byNumber[v];
  if (v.includes("deep")) return "deep";
  if (v.includes("rem")) return "rem";
  if (v.includes("core")) return "core";
  if (v.includes("awake")) return "awake";
  if (v.includes("bed")) return "in bed";
  if (v.includes("asleep") || v.includes("sleep")) return "asleep";
  return v.trim();
}

export function parseSleepLines(raw: unknown): Interval[] {
  if (typeof raw !== "string") return [];
  const out: Interval[] = [];
  for (const line of raw.split(/\r?\n/).slice(0, MAX_LINES)) {
    const [a, b, c] = line.split("|").map((x) => x?.trim() ?? "");
    const start = Date.parse(a);
    const end = Date.parse(b);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || end - start > 16 * 3600e3) continue;
    out.push({ start, end, stage: normalizeStage(c) });
  }
  return out;
}

/** Union length in minutes (Watch + iPhone often record the same stretch twice). */
function unionMinutes(iv: Interval[]): number {
  const s = [...iv].sort((x, y) => x.start - y.start);
  let total = 0;
  let curS = -1;
  let curE = -1;
  for (const i of s) {
    if (i.start > curE) {
      if (curE > curS) total += curE - curS;
      curS = i.start;
      curE = i.end;
    } else curE = Math.max(curE, i.end);
  }
  if (curE > curS) total += curE - curS;
  return Math.round(total / 60000);
}

export type SleepNight = {
  asleep_min: number;
  in_bed_min: number | null;
  deep_min: number | null;
  rem_min: number | null;
  core_min: number | null;
  awake_min: number | null;
  bedtime: string;
  wake_at: string;
};

/**
 * The main sleep in the samples: stretches less than 2 h apart form one sleep; the longest one wins
 * (so an afternoon nap doesn't replace the night). Null if there's no sleep at all.
 */
export function summarizeSleep(samples: Interval[]): SleepNight | null {
  const relevant = samples.filter((s) => ASLEEP.has(s.stage) || s.stage === "in bed" || s.stage === "awake").sort((a, b) => a.start - b.start);
  if (!relevant.length) return null;
  const clusters: Interval[][] = [];
  for (const s of relevant) {
    const last = clusters.at(-1);
    const lastEnd = last ? Math.max(...last.map((x) => x.end)) : -Infinity;
    if (last && s.start - lastEnd < 2 * 3600e3) last.push(s);
    else clusters.push([s]);
  }
  const sleptOf = (c: Interval[]) => unionMinutes(c.filter((s) => ASLEEP.has(s.stage) || s.stage === "in bed"));
  // The most recent sleep of 3 h or more (a 36-hour window can also hold the night before; naps are shorter).
  const substantial = clusters.filter((c) => sleptOf(c) >= 180);
  const main = (substantial.length ? substantial : clusters).at(-1)!;
  // With Watch stages, the phone's coarse "Asleep" records are lower-fidelity duplicates that also
  // cover the Watch's awake spells: Health prefers the stages, and so do we.
  const staged = main.filter((s) => s.stage === "core" || s.stage === "deep" || s.stage === "rem");
  const asleep = staged.length ? staged : main.filter((s) => ASLEEP.has(s.stage));
  const inBed = main.filter((s) => s.stage !== "awake");
  if (!asleep.length && !inBed.length) return null;
  const stage = (name: string) => {
    const iv = main.filter((s) => s.stage === name);
    return iv.length ? unionMinutes(iv) : null;
  };
  const hasStages = main.some((s) => s.stage === "deep" || s.stage === "rem" || s.stage === "core");
  const cap = (m: number) => Math.min(m, 1440);
  return {
    asleep_min: cap(asleep.length ? unionMinutes(asleep) : 0), // 0 = only "In Bed" was recorded (no Watch)
    in_bed_min: cap(unionMinutes(inBed)) || null,
    deep_min: hasStages ? (stage("deep") ?? 0) : null,
    rem_min: hasStages ? (stage("rem") ?? 0) : null,
    core_min: hasStages ? (stage("core") ?? 0) : null,
    awake_min: stage("awake"),
    bedtime: new Date(Math.min(...main.map((s) => s.start))).toISOString(),
    wake_at: new Date(Math.max(...(asleep.length ? asleep : inBed).map((s) => s.end))).toISOString(),
  };
}

export type ReminderItem = { title: string; due: string | null };

export function parseReminderLines(raw: unknown): ReminderItem[] {
  if (typeof raw !== "string") return [];
  const out: ReminderItem[] = [];
  for (const line of raw.split(/\r?\n/).slice(0, 200)) {
    const cut = line.lastIndexOf("|");
    const t = cut >= 0 ? line.slice(0, cut) : line;
    const d = cut >= 0 ? line.slice(cut + 1) : "";
    const title = (t ?? "").replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "").replace(/[\p{Cc}\p{Cf}]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 70);
    if (!title) continue;
    const dd = (d ?? "").trim();
    // "2026-10-05" (no time) is an all-day date in the user's zone: keep it as a date, not UTC midnight.
    const due = /^\d{4}-\d{2}-\d{2}$/.test(dd) ? dd : dd && Number.isFinite(Date.parse(dd)) ? new Date(Date.parse(dd)).toISOString() : null;
    out.push({ title, due });
  }
  // Due ones first, soonest first; then the rest in the phone's order.
  return out.map((it, i) => ({ it, i })).sort((a, b) => (a.it.due && b.it.due ? a.it.due.localeCompare(b.it.due) : a.it.due ? -1 : b.it.due ? 1 : a.i - b.i)).map((x) => x.it);
}

/** The local date someone woke up, as the night's key. */
export function nightKey(wakeIso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date(wakeIso));
}

// ---------------------------------------------------------------- the shortcut's private key
export async function newAppleKey(userId: string): Promise<string> {
  const token = randomBytes(24).toString("base64url");
  const { error } = await createAdminClient()
    .from("apple_links")
    .upsert({ user_id: userId, token_hash: hashToken(token), created_at: new Date().toISOString(), last_sync_at: null }, { onConflict: "user_id" });
  if (error) throw new Error(`apple key: ${error.message}`);
  return token;
}

export async function ownerOfAppleKey(token: string): Promise<string | null> {
  if (!/^[A-Za-z0-9_-]{24,64}$/.test(token)) return null;
  const { data } = await createAdminClient().from("apple_links").select("user_id").eq("token_hash", hashToken(token)).maybeSingle();
  return (data?.user_id as string | undefined) ?? null;
}
