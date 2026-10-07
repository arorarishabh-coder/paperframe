import "server-only";
import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { DEFAULT_TYPES, fetchEvents, isEventType, pause, windowFor, type EventType, type EventsWhen, type LocalEvent } from "./events-feed";

export * from "./events-feed";

/**
 * Local events per person (2026-10-07): each frame's own place, distance, window, kinds,
 * favourite keywords and family filter. Results are cached per choice (shared when two people
 * chose the same), refreshed every 6 hours and straight after a settings change.
 */
export const EVENTS_EVERY_MIN = 360;

export type EventsChoice = { label: string; lat: number; lon: number; radius: number; when: EventsWhen; types: EventType[]; keywords: string[]; family: boolean; timezone: string };

type SettingsRow = { user_id: string; city: string | null; lat: number | null; lon: number | null; timezone: string; events_place: unknown; events_radius: number; events_types: string[]; events_when: string; events_keywords: string[]; events_family: boolean };

export function choiceOf(s: SettingsRow): EventsChoice | null {
  const place = s.events_place as { label?: unknown; lat?: unknown; lon?: unknown } | null;
  const own = place && typeof place.lat === "number" && typeof place.lon === "number" ? { label: String(place.label ?? "").slice(0, 40), lat: place.lat, lon: place.lon } : null;
  const loc = own ?? (s.lat != null && s.lon != null ? { label: (s.city ?? "").split(",")[0], lat: s.lat, lon: s.lon } : null);
  if (!loc) return null;
  const types = (s.events_types ?? []).filter(isEventType);
  return {
    ...loc,
    radius: s.events_radius ?? 25,
    when: (["weekend", "week", "fortnight"] as const).find((w) => w === s.events_when) ?? "week",
    types: types.length ? types : DEFAULT_TYPES,
    keywords: (s.events_keywords ?? []).map((k) => k.trim()).filter(Boolean).slice(0, 5),
    family: s.events_family !== false,
    timezone: s.timezone,
  };
}

/** A hash of the whole choice: never truncated (two choices can't share results), and no location or keywords in the clear. */
export const choiceKey = (c: EventsChoice) =>
  createHash("sha256")
    .update([c.family ? "f" : "a", c.lat.toFixed(2), c.lon.toFixed(2), c.radius, c.when, [...c.types].sort().join("+"), c.keywords.map((k) => k.toLowerCase()).sort().join("+")].join("|"))
    .digest("hex");

/** Shown only while fresh: a feed that keeps failing must not leave last week's events up. */
export const EVENTS_STALE_MS = 24 * 3600e3;

const COLS = "user_id, city, lat, lon, timezone, events_place, events_radius, events_types, events_when, events_keywords, events_family";

/** The job: every user with Events switched on (or one user). One fetch per distinct choice. */
export async function refreshEvents(opts: { userId?: string; force?: boolean } = {}): Promise<{ choices: number; succeeded: number; errors: string[] }> {
  if (!process.env.TICKETMASTER_API_KEY) return { choices: 0, succeeded: 0, errors: [] };
  const db = createAdminClient();
  let q = db.from("settings").select(COLS).contains("pages_enabled", ["events"]);
  if (opts.userId) q = q.eq("user_id", opts.userId);
  const { data } = await q;
  const choices = new Map<string, EventsChoice>();
  for (const s of (data ?? []) as SettingsRow[]) {
    const c = choiceOf(s);
    if (c) choices.set(choiceKey(c), c);
  }
  const errors: string[] = [];
  let succeeded = 0;
  let calls = 0;
  for (const [key, c] of choices) {
    if (!opts.force) {
      const { data: row } = await db.from("events_cache").select("updated_at").eq("key", key).maybeSingle();
      if (row && Date.now() - new Date(row.updated_at as string).getTime() < (EVENTS_EVERY_MIN - 5) * 60_000) continue; // fresh enough
    }
    if (calls++) await pause(300); // spaced out across choices too (5 calls a second)
    try {
      const w = windowFor(c.when, c.timezone);
      const events = await fetchEvents({ lat: c.lat, lon: c.lon, radius: c.radius, types: c.types, start: w.start, end: w.end, keywords: c.keywords, family: c.family });
      await db.from("events_cache").upsert({ key, data: events, updated_at: new Date().toISOString() });
      succeeded++;
    } catch (e) {
      errors.push(`${key}: ${(e as Error).message}`);
    }
  }
  if (!opts.userId) await db.from("events_cache").delete().lt("updated_at", new Date(Date.now() - 2 * 86400e3).toISOString()); // choices nobody has any more
  return { choices: choices.size, succeeded, errors };
}

export async function loadEvents(c: EventsChoice): Promise<LocalEvent[] | null> {
  const { data } = await createAdminClient().from("events_cache").select("data, updated_at").eq("key", choiceKey(c)).maybeSingle();
  if (!data || Date.now() - new Date(data.updated_at as string).getTime() > EVENTS_STALE_MS) return null;
  return (data.data as LocalEvent[] | undefined) ?? null;
}
