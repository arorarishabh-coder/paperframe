import "server-only";
import { isAllowed } from "@/lib/access";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * 7.4 Commute: traffic-aware drive times from the user's home to up to 3 saved places, via the
 * Google Routes API (computeRoutes, TRAFFIC_AWARE = the "Pro" SKU: 5,000 free calls a month).
 * Budget: 3 places x every 20 min x 5 AM–10 PM ≈ 4,650 calls/month for one frame (hard cap 4,800).
 */
const ROUTES_URL = "https://routes.googleapis.com/directions/v2:computeRoutes";
export const MAX_PLACES = 3;
export const COMMUTE_EVERY_MIN = 20;
const ACTIVE_FROM = 5; // local hour, inclusive (the morning page starts at 5)
const ACTIVE_TO = 22; // local hour, exclusive

/** Hard monthly cap across every caller (migration 0016): stays under Google's 5,000 free calls. */
export const ROUTES_MONTHLY_CAP = 4800;

export function routesConfigured(): boolean {
  return !!process.env.GOOGLE_MAPS_API_KEY;
}

export type Drive = { minutes: number; typical: number; distanceM: number; via: string | null };

/** A problem with the user's addresses (shown in Settings). Anything else keeps the last good times. */
export class RouteError extends Error {}
/** The monthly free budget is used up; nothing was called. */
export class BudgetError extends Error {}

/** One traffic-aware drive. Throws RouteError with a user-facing message for bad addresses. */
export async function driveTime(origin: string, destination: string): Promise<Drive> {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!key) throw new RouteError("Google Maps isn't connected yet.");
  const { data: ok, error: capErr } = await createAdminClient().rpc("use_api", { p_sku: "routes-pro", p_cap: ROUTES_MONTHLY_CAP });
  if (capErr) throw new Error(`usage cap: ${capErr.message}`);
  if (!ok) throw new BudgetError("This month's free drive-time lookups are used up; times resume next month.");
  const res = await fetch(ROUTES_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": key,
      "X-Goog-FieldMask": "routes.duration,routes.staticDuration,routes.distanceMeters,routes.description",
    },
    body: JSON.stringify({ origin: { address: origin }, destination: { address: destination }, travelMode: "DRIVE", routingPreference: "TRAFFIC_AWARE" }),
    signal: AbortSignal.timeout(10_000),
  });
  const body = (await res.json().catch(() => ({}))) as {
    routes?: { duration?: string; staticDuration?: string; distanceMeters?: number; description?: string }[];
    error?: { message?: string; status?: string };
  };
  if (!res.ok) {
    const detail = `${body.error?.status ?? ""} ${body.error?.message ?? ""}`;
    // A bad/restricted key or billing problem also comes back as 400/403: that's not the user's address.
    if (/api.?key|permission|billing|quota|disabled|not authorized/i.test(detail) || res.status === 401 || res.status === 403 || res.status === 429) {
      throw new Error(`Google Maps key or quota problem (${res.status}): ${detail.trim()}`);
    }
    if (res.status === 400 || res.status === 404) throw new RouteError("Couldn't find that address. Try a fuller address or a place name with the city.");
    throw new Error(`routes ${res.status}: ${detail.trim()}`);
  }
  const r = body.routes?.[0];
  if (!r?.duration) throw new RouteError("No driving route between those places.");
  const secs = (d?: string) => Number((d ?? "0s").replace(/s$/, ""));
  return {
    minutes: Math.max(1, Math.round(secs(r.duration) / 60)),
    typical: Math.max(1, Math.round(secs(r.staticDuration ?? r.duration) / 60)),
    distanceM: r.distanceMeters ?? 0,
    via: r.description?.trim() || null,
  };
}

function localHour(timeZone: string): number {
  return Number(new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", hourCycle: "h23" }).format(new Date()));
}

/**
 * Refresh drive times for every user with a frame and a home + places (or just `userId`).
 * Outside 5 AM–10 PM local nothing is fetched (and the frame hides the page: data goes stale).
 */
export async function refreshCommutes(opts: { userId?: string; force?: boolean } = {}) {
  const db = createAdminClient();
  if (!routesConfigured()) return { users: 0, fetched: 0, succeeded: 0, errors: [] as string[], skipped: "GOOGLE_MAPS_API_KEY not set" };
  let users: string[];
  if (opts.userId) users = [opts.userId];
  else {
    const { data: frames } = await db.from("devices").select("user_id").not("user_id", "is", null);
    users = [...new Set((frames ?? []).map((f) => f.user_id as string))];
  }
  let fetched = 0;
  let succeeded = 0;
  const errors: string[] = [];
  for (const uid of users) {
    // Same invite gate as the app: a removed user's addresses are never sent to Google again.
    const { data: u } = await db.auth.admin.getUserById(uid);
    if (!(await isAllowed(u.user?.email))) continue;
    const { data: s } = await db.from("settings").select("timezone, pages_enabled").eq("user_id", uid).maybeSingle();
    if (!s || !(s.pages_enabled as string[]).includes("commute")) continue;
    const h = localHour(s.timezone as string);
    if (!opts.force && (h < ACTIVE_FROM || h >= ACTIVE_TO)) continue;
    const { data: places } = await db.from("places").select("id, kind, address").eq("user_id", uid).order("position");
    const home = places?.find((p) => p.kind === "home");
    const dests = (places ?? []).filter((p) => p.kind === "place").slice(0, MAX_PLACES);
    if (!home || !dests.length) continue;
    const { data: last } = await db.from("commute_times").select("place_id, fetched_at").eq("user_id", uid);
    const lastAt = new Map((last ?? []).map((l) => [l.place_id as string, new Date(l.fetched_at as string).getTime()]));
    for (const d of dests) {
      // Cost guard: never more often than every 15 min per place, even for manual/scoped runs.
      if (Date.now() - (lastAt.get(d.id) ?? 0) < 15 * 60_000) continue;
      fetched++;
      try {
        const t = await driveTime(home.address, d.address);
        const { error: up } = await db.from("commute_times").upsert({ place_id: d.id, user_id: uid, minutes: t.minutes, typical_minutes: t.typical, distance_m: t.distanceM, via: t.via, error: null, fetched_at: new Date().toISOString() });
        if (up) throw new Error(`save: ${up.message}`); // e.g. the place was just removed in Settings
        succeeded++;
      } catch (e) {
        const msg = (e as Error).message;
        if (e instanceof RouteError) {
          await db.from("commute_times").upsert({ place_id: d.id, user_id: uid, minutes: null, typical_minutes: null, distance_m: null, via: null, error: msg, fetched_at: new Date().toISOString() });
        }
        errors.push(`${uid}/${d.id}: ${msg}`);
        if (e instanceof BudgetError) return { users: users.length, fetched, succeeded, errors };
      }
    }
  }
  return { users: users.length, fetched, succeeded, errors };
}
