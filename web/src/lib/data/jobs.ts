import "server-only";
import type { PageType } from "@/render/types";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureRendered } from "@/lib/device/render-store";
import type { Settings } from "@/lib/settings";
import { captionPending } from "./captions";
import { COMMUTE_EVERY_MIN, refreshCommutes } from "./commute";
import { refreshQuotes } from "./markets";
import { refreshNews } from "./news";
import { refreshAllWeather } from "./weather";

export type JobName = "weather" | "quotes" | "news" | "captions" | "commute" | "render";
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
  return (await ensureRendered(settings, pages)).length;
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
        case "quotes":
          return quotesDue(last);
        case "news":
          return minutesSince(last?.last_run_at) >= 20;
        case "commute":
          return minutesSince(last?.last_run_at) >= COMMUTE_EVERY_MIN - 1;
        case "captions":
        case "render":
          return true;
      }
    };

    const results = [];
    if (await due("weather")) results.push(await record("weather", () => refreshAllWeather({ userId: scope.userId }), scoped));
    if (await due("quotes")) results.push(await record("quotes", () => refreshQuotes({ userId: scope.userId }), scoped));
    if (await due("news")) results.push(await record("news", () => refreshNews(), scoped));
    if (await due("commute")) results.push(await record("commute", () => refreshCommutes({ userId: scope.userId }), scoped));
    if (await due("captions")) results.push(await record("captions", () => captionPending(6, undefined, scope.userId), scoped));
    if (await due("render")) results.push(await record("render", () => renderAll(scope), scoped));
    return results;
  } finally {
    if (!scoped) await releaseLock();
  }
}
