import "server-only";
import { apiBase, ReconnectError, PROVIDER_NAMES, type Provider } from "./oauth";

/** Read-only calendar + mail calls for connected Google / Microsoft 365 accounts. */
export type CalEvent = { title: string; location: string | null; start: Date; end: Date | null; allDay: boolean; day: string | null };
export type RemoteCalendar = { id: string; name: string; primary: boolean };
export class GoneError extends Error {} // the calendar was deleted or unshared at the provider
const timeoutMs = 15000;
export type MailItem = { id: string; from: string; subject: string; preview: string; received: string; important: boolean; unread: boolean; flagged: boolean };

const MAX_EVENTS = 400;

async function api<T>(p: Provider, path: string, token: string, headers: Record<string, string> = {}): Promise<T> {
  const res = await fetch(`${apiBase(p)}${path}`, { headers: { Authorization: `Bearer ${token}`, ...headers }, signal: AbortSignal.timeout(timeoutMs), cache: "no-store" });
  if (res.status === 401) throw new ReconnectError(`${PROVIDER_NAMES[p]} access was removed or expired. Connect again.`);
  if (res.status === 403) {
    // Google also answers 403 for rate limits: those are temporary, not lost access.
    const reason = JSON.stringify(await res.json().catch(() => ({})));
    if (/rateLimit|userRateLimit|quotaExceeded|ErrorThrottled/i.test(reason)) throw new Error(`${p} api: rate limited`);
    throw new ReconnectError(`${PROVIDER_NAMES[p]} didn't allow this. Connect again and allow access.`);
  }
  if (res.status === 404 || res.status === 410) throw new GoneError("That calendar isn't available any more.");
  if (!res.ok) throw new Error(`${p} api: ${res.status}`);
  return (await res.json()) as T;
}

// ---------------------------------------------------------------- calendars
export async function listCalendars(p: Provider, token: string): Promise<RemoteCalendar[]> {
  const out: RemoteCalendar[] = [];
  if (p === "google") {
    let page: string | undefined;
    do {
      const q = new URLSearchParams({ maxResults: "250", minAccessRole: "reader", ...(page ? { pageToken: page } : {}) });
      const r = await api<{ items?: { id: string; summary?: string; summaryOverride?: string; primary?: boolean; deleted?: boolean }[]; nextPageToken?: string }>(p, `/users/me/calendarList?${q}`, token);
      for (const c of r.items ?? []) if (!c.deleted) out.push({ id: c.id, name: c.summaryOverride || c.summary || c.id, primary: !!c.primary });
      page = r.nextPageToken;
    } while (page && out.length < 200);
  } else {
    let next: string | undefined = `/me/calendars?${new URLSearchParams({ $select: "id,name,isDefaultCalendar", $top: "100" })}`;
    for (let pages = 0; next && out.length < 200 && pages < 5; pages++) {
      const r: { value?: { id: string; name?: string; isDefaultCalendar?: boolean }[]; "@odata.nextLink"?: string } = await api(p, next, token);
      for (const c of r.value ?? []) out.push({ id: c.id, name: c.name || "Calendar", primary: !!c.isDefaultCalendar });
      const link = r["@odata.nextLink"];
      next = link ? link.slice(link.indexOf("/me/")) : undefined; // stay on our fixed host
    }
  }
  return out.sort((a, b) => Number(b.primary) - Number(a.primary) || a.name.localeCompare(b.name));
}

type GEvent = { status?: string; summary?: string; location?: string; start?: { date?: string; dateTime?: string }; end?: { date?: string; dateTime?: string }; attendees?: { self?: boolean; responseStatus?: string }[] };
type MEvent = { subject?: string; isAllDay?: boolean; isCancelled?: boolean; location?: { displayName?: string }; start?: { dateTime?: string }; end?: { dateTime?: string }; responseStatus?: { response?: string } };

/** Google events → ours. Recurring ones arrive expanded (singleEvents); declined and cancelled are skipped. */
export function mapGoogle(items: GEvent[]): CalEvent[] {
  const out: CalEvent[] = [];
  for (const e of items) {
    if (e.status === "cancelled" || e.attendees?.some((a) => a.self && a.responseStatus === "declined")) continue;
    if (e.start?.date) {
      out.push({ title: e.summary || "(no title)", location: e.location || null, start: new Date(`${e.start.date}T00:00:00Z`), end: new Date(`${e.end?.date ?? e.start.date}T00:00:00Z`), allDay: true, day: e.start.date });
    } else if (e.start?.dateTime) {
      out.push({ title: e.summary || "(no title)", location: e.location || null, start: new Date(e.start.dateTime), end: e.end?.dateTime ? new Date(e.end.dateTime) : null, allDay: false, day: null });
    }
  }
  return out;
}

/** Microsoft events (requested in UTC) → ours. All-day events keep their calendar date. */
export function mapMicrosoft(items: MEvent[]): CalEvent[] {
  const utc = (s: string) => new Date(/[zZ]|[+-]\d\d:\d\d$/.test(s) ? s : `${s}Z`);
  const out: CalEvent[] = [];
  for (const e of items) {
    if (e.isCancelled || e.responseStatus?.response === "declined" || !e.start?.dateTime) continue;
    const title = e.subject || "(no title)";
    const location = e.location?.displayName || null;
    if (e.isAllDay) {
      const day = e.start.dateTime.slice(0, 10);
      const endDay = (e.end?.dateTime ?? e.start.dateTime).slice(0, 10);
      out.push({ title, location, start: new Date(`${day}T00:00:00Z`), end: new Date(`${endDay}T00:00:00Z`), allDay: true, day });
    } else {
      out.push({ title, location, start: utc(e.start.dateTime), end: e.end?.dateTime ? utc(e.end.dateTime) : null, allDay: false, day: null });
    }
  }
  return out;
}

export async function fetchEvents(p: Provider, token: string, calId: string, from: Date, to: Date): Promise<CalEvent[]> {
  if (p === "google") {
    const items: GEvent[] = [];
    let page: string | undefined;
    do {
      const q = new URLSearchParams({ timeMin: from.toISOString(), timeMax: to.toISOString(), singleEvents: "true", orderBy: "startTime", maxResults: "250", ...(page ? { pageToken: page } : {}) });
      const r = await api<{ items?: GEvent[]; nextPageToken?: string }>(p, `/calendars/${encodeURIComponent(calId)}/events?${q}`, token);
      items.push(...(r.items ?? []));
      page = r.nextPageToken;
    } while (page && items.length < MAX_EVENTS);
    return mapGoogle(items).slice(0, MAX_EVENTS);
  }
  const items: MEvent[] = [];
  const q = new URLSearchParams({ startDateTime: from.toISOString(), endDateTime: to.toISOString(), $select: "subject,isAllDay,isCancelled,location,start,end,responseStatus", $orderby: "start/dateTime", $top: "250" });
  let next: string | undefined = `/me/calendars/${encodeURIComponent(calId)}/calendarView?${q}`;
  for (let pages = 0; next && items.length < MAX_EVENTS && pages < 10; pages++) {
    const r: { value?: MEvent[]; "@odata.nextLink"?: string } = await api(p, next, token, { Prefer: 'outlook.timezone="UTC"' });
    items.push(...(r.value ?? []));
    const link = r["@odata.nextLink"];
    next = link ? link.slice(link.indexOf("/me/")) : undefined;
  }
  return mapMicrosoft(items).slice(0, MAX_EVENTS);
}

// ---------------------------------------------------------------- mail (Microsoft 365 only)
/** Recent inbox mail: sender, subject and Outlook's short preview only (no bodies, no attachments). */
export async function recentMail(token: string, since: Date): Promise<MailItem[]> {
  const q = new URLSearchParams({
    $filter: `receivedDateTime ge ${since.toISOString()}`,
    $orderby: "receivedDateTime desc",
    $top: "40",
    $select: "id,subject,from,bodyPreview,receivedDateTime,importance,isRead,inferenceClassification,flag",
  });
  const r = await api<{
    value?: { id: string; subject?: string; from?: { emailAddress?: { name?: string; address?: string } }; bodyPreview?: string; receivedDateTime: string; importance?: string; isRead?: boolean; inferenceClassification?: string; flag?: { flagStatus?: string } }[];
  }>("microsoft", `/me/mailFolders/inbox/messages?${q}`, token);
  return (r.value ?? [])
    .filter((m) => m.inferenceClassification !== "other") // Outlook's "Other" tab: newsletters, promotions
    .map((m) => ({
      id: m.id,
      from: noTags(m.from?.emailAddress?.name || m.from?.emailAddress?.address || "Unknown").slice(0, 80),
      subject: noTags(m.subject || "(no subject)").slice(0, 200),
      preview: noTags(m.bodyPreview || "").replace(/\s+/g, " ").slice(0, 300),
      received: m.receivedDateTime,
      important: m.importance === "high",
      unread: !m.isRead,
      flagged: m.flag?.flagStatus === "flagged",
    }));
}

/** Email text is wrapped in <email> markup for the AI: angle brackets inside it are removed so it can't fake that markup. */
const noTags = (s: string) => s.replace(/[<>]/g, " ");
