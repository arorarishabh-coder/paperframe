import "server-only";
import type { PageType } from "@/render/types";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureRendered } from "@/lib/device/render-store";
import type { Settings } from "@/lib/settings";
import { captionPending } from "./captions";
import { COMMUTE_EVERY_MIN, refreshCommutes } from "./commute";
import { CALENDAR_EVERY_MIN, refreshCalendars } from "./calendar";
import { MAIL_EVERY_MIN, refreshMailTasks } from "./mail-tasks";
import { refreshQuotes } from "./markets";
import { refreshNews } from "./news";
import { jumpToRoutine, listRoutines } from "@/lib/routines";
import { refreshSchwab, SCHWAB_EVERY_MIN, SCHWAB_MARKET_EVERY_MIN } from "./schwab";
import { anyLive, refreshSports } from "./sports";
import { refreshEvents } from "./events";
import { refreshAllWeather } from "./weather";

export type JobName = "weather" | "schwab" | "quotes" | "sports" | "events" | "news" | "captions" | "commute" | "calendar" | "mail" | "render";
type JobRun = { job: string; last_run_at: string | null; last_ok_at: string | null };
/** Limit a run to one user's data (manual refresh buttons, the live test). News is shared and never scoped. */
export type Scope = { userId?: string };

const minutesSince = (iso: string | null | undefined) => (iso ? (Date.now() - new Date(iso).getTime()) / 60000 : Infinity);
const LOCK = "tick-lock";
const LOCK_MINUTES = 6; // > the route's maxDuration (300 s)

/** US market clock in New York time (weekdays; holidays are harmless extra runs). */
function nyNow() {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "numeric", hour12: false }).formatToParts(new Date()).map((x) => [x.type, x.value]),
  );
  return { weekday: !["Sat", "Sun"].includes(p.weekday), minutes: (Number(p.hour) % 24) * 60 + Number(p.minute) };
}

async function quotesDue(last: JobRun | undefined): Promise<boolean> {
  const db = createAdminClient();
  // A holding added since the last run → run now. (Not "any ticker without a quote": an unknown
  // or delisted symbol would otherwise re-trigger every tick forever, QA-71.)
  if (last?.last_run_at) {
    const { count } = await db.from("portfolio_lots").select("*", { count: "exact", head: true }).gt("created_at", last.last_run_at);
    if (count) return true;
  }
  const since = minutesSince(last?.last_ok_at);
  if (since === Infinity) return true;
  const ny = nyNow();
  const open = 9 * 60 + 30;
  const closeRun = 16 * 60 + 10; // PRD §7: 16:10 ET
  if (ny.weekday && ny.minutes >= open && ny.minutes <= 16 * 60 + 30) return since >= 30; // intraday refresh
  if (ny.weekday && ny.minutes >= closeRun) return since >= ny.minutes - closeRun; // once after the close
  return since >= 6 * 60; // nights/weekends: crypto + a sanity refresh
}

type Detail = { errors?: string[]; succeeded?: number };

async function record(job: JobName, fn: () => Promise<Detail>, scoped: boolean) {
  const db = createAdminClient();
  const started = new Date().toISOString();
  try {
    const detail = await fn();
    const errs = detail.errors ?? [];
    // Healthy only if something worked (QA-77): a run where every item failed isn't "ok".
    const ok = !errs.length || (detail.succeeded ?? 0) > 0;
    // A one-user run (refresh button, test) must not move the global schedule.
    if (!scoped) {
      await db.from("job_runs").upsert({
        job,
        last_run_at: started,
        ...(ok ? { last_ok_at: started } : {}),
        last_error: errs.length ? errs.slice(0, 5).join(" | ").slice(0, 2000) : null,
        detail,
      });
    }
    return { job, ok, detail };
  } catch (e) {
    if (!scoped) await db.from("job_runs").upsert({ job, last_run_at: started, last_error: (e as Error).message.slice(0, 2000) });
    return { job, ok: false, error: (e as Error).message };
  }
}

/** Render one user's pages (after a settings change, a new photo, or a scoped run). */
export async function renderUser(userId: string) {
  const db = createAdminClient();
  const { data: s } = await db.from("settings").select("*").eq("user_id", userId).maybeSingle();
  if (!s) return 0;
  const settings = s as Settings;
  const pages = settings.page_order.filter((p) => settings.pages_enabled.includes(p)) as PageType[];
  const out = await ensureRendered(settings, pages);
  if (out.some((r) => r.page === "morning")) await jumpToMorning(settings);
  const routine = out.find((r) => r.page === "routine");
  if (routine) {
    const results = routine.item_id.startsWith("results-");
    const r = (await listRoutines(userId)).find((x) => x.id === routine.item_id.replace(/^results-/, ""));
    const quiet = inQuietHours(localNow(settings.timezone).hhmm, settings.quiet_start, settings.quiet_end);
    // Once, when its window or results hour opens; a results page waits for quiet hours to end (no flash in a child's room).
    if (r && !(results && quiet)) await jumpToRoutine(userId, r, settings.timezone, results ? "results" : "chart");
  }
  return out.length;
}

/** "HH:MM" now in the user's time zone, and the local date. */
function localNow(timeZone: string) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).map((x) => [x.type, x.value]),
  );
  return { hhmm: `${p.hour}:${p.minute}`, date: `${p.year}-${p.month}-${p.day}` };
}

/** Same rule as the device (quiet.py): start..end, wrapping past midnight. */
export function inQuietHours(hhmm: string, start: string | null, end: string | null): boolean {
  if (!start || !end) return false;
  const [a, b] = [start.slice(0, 5), end.slice(0, 5)];
  return a <= b ? hhmm >= a && hhmm < b : hhmm >= a || hhmm < b;
}

/**
 * The morning page comes first in the order, but a frame mid-rotation would only reach it after a
 * full cycle (or never, with auto-advance off). So once a day, when it first appears outside quiet
 * hours, ask the frame to show it (Show on frame). Never during quiet hours: that would flash at night.
 */
async function jumpToMorning(settings: Settings) {
  const now = localNow(settings.timezone);
  if (inQuietHours(now.hhmm, settings.quiet_start, settings.quiet_end)) return;
  await createAdminClient()
    .from("devices")
    .update({ push_requested_at: new Date().toISOString(), push_page: "morning", morning_pushed_on: now.date })
    .eq("user_id", settings.user_id)
    .or(`morning_pushed_on.is.null,morning_pushed_on.neq.${now.date}`);
}

/** Re-render every user who has a connected frame (or just `scope.userId`), so syncs stay fast. */
async function renderAll(scope: Scope): Promise<Detail & { users: number; items: number }> {
  const db = createAdminClient();
  let users: string[];
  if (scope.userId) users = [scope.userId];
  else {
    const { data: frames } = await db.from("devices").select("user_id").not("user_id", "is", null);
    users = [...new Set((frames ?? []).map((f) => f.user_id as string))];
  }
  let items = 0;
  let succeeded = 0;
  const errors: string[] = [];
  for (const uid of users) {
    try {
      items += await renderUser(uid);
      succeeded++;
    } catch (e) {
      errors.push(`${uid}: ${(e as Error).message}`);
    }
  }
  return { users: users.length, items, succeeded, errors };
}

/** Only one tick at a time (QA-73): a lease row in job_runs; a crashed run's lease expires. */
async function acquireLock(): Promise<boolean> {
  const db = createAdminClient();
  await db.from("job_runs").upsert({ job: LOCK }, { onConflict: "job", ignoreDuplicates: true });
  const staleBefore = new Date(Date.now() - LOCK_MINUTES * 60_000).toISOString();
  const { data } = await db
    .from("job_runs")
    .update({ last_run_at: new Date().toISOString() })
    .eq("job", LOCK)
    .or(`last_run_at.is.null,last_run_at.lt.${staleBefore}`)
    .select("job");
  return !!data?.length;
}
async function releaseLock() {
  await createAdminClient().from("job_runs").update({ last_run_at: null }).eq("job", LOCK);
}

/** Run whatever is due (or exactly `force`), in dependency order: data first, then renders. */
export async function tick(force: JobName[] = [], scope: Scope = {}) {
  const scoped = !!scope.userId;
  if (!scoped && !(await acquireLock())) return [{ job: "tick", ok: true, detail: { skipped: "another run is in progress" } }];
  try {
    const db = createAdminClient();
    const { data } = await db.from("job_runs").select("job, last_run_at, last_ok_at");
    const runs = new Map((data ?? []).map((r) => [r.job, r as JobRun]));
    const due = async (job: JobName) => {
      if (force.length || scoped) return force.length ? force.includes(job) : job !== "news";
      const last = runs.get(job);
      switch (job) {
        case "weather":
          return minutesSince(last?.last_run_at) >= 10;
        case "schwab": {
          // Every 15 min while US markets are open (9:30–4:30 ET weekdays), hourly otherwise.
          const ny = nyNow();
          const open = ny.weekday && ny.minutes >= 9 * 60 + 30 && ny.minutes <= 16 * 60 + 30;
          return minutesSince(last?.last_run_at) >= (open ? SCHWAB_MARKET_EVERY_MIN : SCHWAB_EVERY_MIN) - 1;
        }
        case "quotes":
          return quotesDue(last);
        case "news":
          return minutesSince(last?.last_run_at) >= 20;
        case "events":
          return minutesSince(last?.last_run_at) >= 30; // each choice refreshes itself every 6 h; new choices are picked up within 30 min
        case "sports":
          // Every 15 min; every 5 (each tick) while a followed team is playing.
          return minutesSince(last?.last_run_at) >= ((await anyLive()) ? 4 : 14);
        case "commute":
          return minutesSince(last?.last_run_at) >= COMMUTE_EVERY_MIN - 1;
        case "calendar":
          return minutesSince(last?.last_run_at) >= CALENDAR_EVERY_MIN - 1;
        case "mail":
          return minutesSince(last?.last_run_at) >= MAIL_EVERY_MIN - 1;
        case "captions":
        case "render":
          return true;
      }
    };

    const results = [];
    if (await due("weather")) results.push(await record("weather", () => refreshAllWeather({ userId: scope.userId }), scoped));
    // Schwab first: newly bought tickers then get prices in the same run.
    if (await due("schwab")) results.push(await record("schwab", () => refreshSchwab({ userId: scope.userId }), scoped));
    if (await due("quotes")) results.push(await record("quotes", () => refreshQuotes({ userId: scope.userId }), scoped));
    if (await due("events")) results.push(await record("events", () => refreshEvents({ userId: scope.userId }), scoped));
    if (await due("sports")) results.push(await record("sports", () => refreshSports({ userId: scope.userId }), scoped));
    if (await due("news")) results.push(await record("news", () => refreshNews(), scoped));
    if (await due("calendar")) results.push(await record("calendar", () => refreshCalendars({ userId: scope.userId }), scoped));
    if (await due("mail")) results.push(await record("mail", () => refreshMailTasks({ userId: scope.userId }), scoped));
    if (await due("commute")) results.push(await record("commute", () => refreshCommutes({ userId: scope.userId }), scoped));
    if (await due("captions")) results.push(await record("captions", () => captionPending(6, undefined, scope.userId), scoped));
    if (await due("render")) results.push(await record("render", () => renderAll(scope), scoped));
    return results;
  } finally {
    if (!scoped) await releaseLock();
  }
}
