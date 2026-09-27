import "server-only";
import type { PageType } from "@/render/types";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureRendered } from "@/lib/device/render-store";
import type { Settings } from "@/lib/settings";
import { captionPending } from "./captions";
import { refreshQuotes } from "./markets";
import { refreshNews } from "./news";
import { refreshAllWeather } from "./weather";

export type JobName = "weather" | "quotes" | "news" | "captions" | "render";
type JobRun = { job: string; last_run_at: string | null; last_ok_at: string | null };

const minutesSince = (iso: string | null | undefined) => (iso ? (Date.now() - new Date(iso).getTime()) / 60000 : Infinity);

/** US market clock in New York time (weekdays; holidays are harmless extra runs). */
function nyNow() {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "numeric", hour12: false }).formatToParts(new Date()).map((x) => [x.type, x.value]),
  );
  return { weekday: !["Sat", "Sun"].includes(p.weekday), minutes: (Number(p.hour) % 24) * 60 + Number(p.minute) };
}

async function quotesDue(last: JobRun | undefined): Promise<boolean> {
  const db = createAdminClient();
  // A holding with no price yet (just added) → run now.
  const { data: lots } = await db.from("portfolio_lots").select("ticker");
  const tickers = [...new Set((lots ?? []).map((l) => l.ticker as string))];
  if (tickers.length) {
    const { data: q } = await db.from("quotes").select("ticker").in("ticker", tickers);
    if ((q ?? []).length < tickers.length) return true;
  }
  const since = minutesSince(last?.last_ok_at);
  if (since === Infinity) return true;
  const ny = nyNow();
  const open = 9 * 60 + 30;
  const closeRun = 16 * 60 + 10; // PRD §7: 16:10 ET
  if (ny.weekday && ny.minutes >= open && ny.minutes <= 16 * 60 + 30) return since >= 30; // intraday refresh
  if (ny.weekday && ny.minutes >= closeRun) return since >= (ny.minutes - closeRun); // once after the close
  return since >= 6 * 60; // nights/weekends: crypto + a sanity refresh
}

async function record(job: JobName, fn: () => Promise<unknown>) {
  const db = createAdminClient();
  const started = new Date().toISOString();
  try {
    const detail = await fn();
    const errs = (detail as { errors?: string[] })?.errors ?? [];
    await db.from("job_runs").upsert({ job, last_run_at: started, last_ok_at: started, last_error: errs.length ? errs.slice(0, 5).join(" | ").slice(0, 2000) : null, detail });
    return { job, ok: true, detail };
  } catch (e) {
    await db.from("job_runs").upsert({ job, last_run_at: started, last_error: (e as Error).message.slice(0, 2000) });
    return { job, ok: false, error: (e as Error).message };
  }
}

/** Re-render every user who has a connected frame, so syncs stay fast. */
async function renderAll() {
  const db = createAdminClient();
  const { data: frames } = await db.from("devices").select("user_id").not("user_id", "is", null);
  const users = [...new Set((frames ?? []).map((f) => f.user_id as string))];
  let items = 0;
  const errors: string[] = [];
  for (const uid of users) {
    try {
      const { data: s } = await db.from("settings").select("*").eq("user_id", uid).single();
      if (!s) continue;
      const settings = s as Settings;
      const pages = settings.page_order.filter((p) => settings.pages_enabled.includes(p)) as PageType[];
      items += (await ensureRendered(settings, pages)).length;
    } catch (e) {
      errors.push(`${uid}: ${(e as Error).message}`);
    }
  }
  return { users: users.length, items, errors };
}

/** Run whatever is due (or exactly `force`), in dependency order: data first, then renders. */
export async function tick(force: JobName[] = []) {
  const db = createAdminClient();
  const { data } = await db.from("job_runs").select("job, last_run_at, last_ok_at");
  const runs = new Map((data ?? []).map((r) => [r.job, r as JobRun]));
  const due = async (job: JobName) => {
    if (force.length) return force.includes(job);
    const last = runs.get(job);
    switch (job) {
      case "weather":
        return minutesSince(last?.last_run_at) >= 10;
      case "quotes":
        return quotesDue(last);
      case "news":
        return minutesSince(last?.last_run_at) >= 20;
      case "captions":
      case "render":
        return true;
    }
  };

  const results = [];
  if (await due("weather")) results.push(await record("weather", () => refreshAllWeather()));
  if (await due("quotes")) results.push(await record("quotes", () => refreshQuotes()));
  if (await due("news")) results.push(await record("news", () => refreshNews()));
  if (await due("captions")) results.push(await record("captions", () => captionPending()));
  if (await due("render")) results.push(await record("render", () => renderAll()));
  return results;
}
