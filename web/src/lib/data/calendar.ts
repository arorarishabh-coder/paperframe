import "server-only";
import { isAllowed } from "@/lib/access";
import { createAdminClient } from "@/lib/supabase/admin";
import { allowedUrl, safeFetch } from "./safe-fetch";
import { parseIcs, type CalEvent, type ParsedEvents } from "./calendar-ics";

export type { CalEvent };

/**
 * Calendars added by their private iCal/ICS link (Google "Secret address in iCal format", iCloud
 * "Public Calendar" share link, Outlook "ICS" publish link). Read-only. Only these hosts are fetched
 * (no SSRF), the body is size-capped, and the link itself never leaves the server.
 */
export const CAL_HOSTS = ["calendar.google.com", "icloud.com", "outlook.live.com", "outlook.office365.com", "outlook.office.com"];
export const MAX_FEEDS = 5;
export const CALENDAR_EVERY_MIN = 15;
const WINDOW_BACK_MS = 86400e3;
const WINDOW_AHEAD_MS = 14 * 86400e3;

/** webcal:// → https://, trimmed; null if it isn't a link from a supported calendar host. */
export function normalizeCalendarUrl(raw: string): string | null {
  const t = raw.trim().replace(/^webcals?:\/\//i, "https://");
  return allowedUrl(t, CAL_HOSTS)?.toString() ?? null;
}

export async function fetchCalendar(url: string, userTz: string): Promise<ParsedEvents> {
  const body = await safeFetch(url, { maxBytes: 5_000_000, types: /text\/calendar|text\/plain|application\/(octet-stream|ics)/i, hosts: CAL_HOSTS, timeoutMs: 15000 });
  if (!body) throw new Error("Couldn't load that calendar link. Check it's the private iCal (ICS) address and that it's still shared.");
  const text = body.toString("utf8");
  if (!text.includes("BEGIN:VCALENDAR")) throw new Error("That link isn't a calendar (iCal/ICS) file.");
  const now = Date.now();
  try {
    return parseIcs(text, new Date(now - WINDOW_BACK_MS), new Date(now + WINDOW_AHEAD_MS), userTz);
  } catch {
    throw new Error("That calendar file couldn't be read."); // never echo the file's contents
  }
}

/** "Main St Dental, 123 Main St, Coppell, TX 75019, USA" → "Main St Dental": one short line on the frame. */
export function shortLocation(loc: string | null): string | null {
  const first = loc?.split(/[\n,]/)[0].trim();
  return first ? first.slice(0, 60) : null;
}

export async function userTimezone(userId: string): Promise<string> {
  const { data } = await createAdminClient().from("settings").select("timezone").eq("user_id", userId).maybeSingle();
  return (data?.timezone as string | undefined) ?? "UTC";
}

/**
 * Store one feed's events and its status. New rows go in first and the old ones (lower ids) are
 * removed after, so a failed insert leaves the previous events in place instead of an empty calendar.
 */
export async function saveFeedEvents(feed: { id: string; user_id: string }, events: ParsedEvents) {
  const db = createAdminClient();
  const { data: last } = await db.from("calendar_events").select("id").eq("feed_id", feed.id).order("id", { ascending: false }).limit(1).maybeSingle();
  if (events.length) {
    const { error } = await db.from("calendar_events").insert(
      events.map((e) => ({ feed_id: feed.id, user_id: feed.user_id, title: e.title.slice(0, 200), location: shortLocation(e.location), start_at: e.start.toISOString(), end_at: e.end?.toISOString() ?? null, all_day: e.allDay, day: e.day })),
    );
    if (error) throw new Error(error.message);
  }
  if (last) {
    const { error: del } = await db.from("calendar_events").delete().eq("feed_id", feed.id).lte("id", last.id);
    if (del) throw new Error(del.message);
  }
  const warning = events.truncated ? "Some repeating events took too long to read and may be missing." : null;
  await db.from("calendar_feeds").update({ last_ok_at: new Date().toISOString(), last_error: warning }).eq("id", feed.id);
}

/** The job: refresh every feed of invited users (or just `userId`). A failing feed keeps its last events. */
export async function refreshCalendars(opts: { userId?: string } = {}) {
  const db = createAdminClient();
  let q = db.from("calendar_feeds").select("id, user_id, url");
  if (opts.userId) q = q.eq("user_id", opts.userId);
  const { data: feeds } = await q;
  let succeeded = 0;
  const errors: string[] = [];
  const allowed = new Map<string, boolean>();
  const zones = new Map<string, string>();
  for (const f of feeds ?? []) {
    if (!allowed.has(f.user_id)) {
      const { data: u } = await db.auth.admin.getUserById(f.user_id);
      allowed.set(f.user_id, await isAllowed(u.user?.email));
      zones.set(f.user_id, await userTimezone(f.user_id));
    }
    if (!allowed.get(f.user_id)) continue;
    try {
      await saveFeedEvents(f, await fetchCalendar(f.url, zones.get(f.user_id) ?? "UTC"));
      succeeded++;
    } catch (e) {
      const msg = (e as Error).message.slice(0, 300);
      await db.from("calendar_feeds").update({ last_error: msg }).eq("id", f.id);
      errors.push(`${f.id}: ${msg}`); // never the link itself
    }
  }
  return { feeds: feeds?.length ?? 0, succeeded, errors };
}
