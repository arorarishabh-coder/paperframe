import ICAL from "ical.js";

/** Pure iCal parsing (no server deps, so scripts/check-calendar.ts can test it). */
export const MAX_EVENTS = 400;
const FEED_MS = 4000; // time budget for expanding all of one feed's repeating events (shared 5-min tick)

export type CalEvent = { title: string; location: string | null; start: Date; end: Date | null; allDay: boolean; day: string | null };
/** `truncated`: some repeating events weren't expanded in time (the feed reports it instead of hiding it). */
export type ParsedEvents = CalEvent[] & { truncated?: boolean };

const formats = new Map<string, Intl.DateTimeFormat | null>();
function fmt(tz: string) {
  if (!formats.has(tz)) {
    try {
      formats.set(tz, new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }));
    } catch {
      formats.set(tz, null);
    }
  }
  return formats.get(tz)!;
}
const isIana = (tz: string) => !!fmt(tz);

/** UTC offset (ms) of `tz` at instant `t`. */
function offsetAt(tz: string, t: number) {
  const p = Object.fromEntries(fmt(tz)!.formatToParts(new Date(t)).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(t / 1000) * 1000;
}

/** A wall-clock time in `tz` → the instant. */
function wallToDate(t: ICAL.Time, tz: string) {
  const guess = Date.UTC(t.year, t.month - 1, t.day, t.hour, t.minute, t.second);
  const first = guess - offsetAt(tz, guess);
  return new Date(guess - offsetAt(tz, first));
}

/**
 * Events overlapping [from, to], recurring ones expanded (with their moved/cancelled instances).
 * Times never depend on the server's own zone: IANA zones are converted with Intl, other zones
 * (Outlook's "Central Standard Time") use the file's VTIMEZONE, and floating times or unknown zones
 * are read in `userTz`. All-day events carry their calendar date (`day`) and UTC-midnight bounds.
 */
export function parseIcs(text: string, from: Date, to: Date, userTz = "UTC", budgetMs = FEED_MS): ParsedEvents {
  const deadline = Date.now() + budgetMs;
  let truncated = false;
  const root = new ICAL.Component(ICAL.parse(text));
  ICAL.TimezoneService.reset(); // the registry is process-wide: never let one feed's zones leak into another's
  const defined = new Set<string>();
  for (const tz of root.getAllSubcomponents("vtimezone")) {
    try {
      ICAL.TimezoneService.register(tz);
      defined.add(String(tz.getFirstPropertyValue("tzid")));
    } catch {
      /* unusable zone: its events are read in the user's zone */
    }
  }
  // `hint`: the TZID written on the event's DTSTART (ical.js turns zones it doesn't know into "floating").
  const toDate = (t: ICAL.Time, hint?: string | null): Date => {
    if (t.isDate) return new Date(Date.UTC(t.year, t.month - 1, t.day));
    let tzid = t.zone?.tzid ?? "floating";
    if (tzid === "floating" && hint) tzid = hint;
    if (tzid === "UTC" || tzid === "Z") return t.toJSDate();
    if (tzid !== "floating" && isIana(tzid)) return wallToDate(t, tzid);
    if (defined.has(tzid)) return t.toJSDate();
    return wallToDate(t, isIana(userTz) ? userTz : "UTC");
  };

  const all = root.getAllSubcomponents("vevent").map((v) => new ICAL.Event(v));
  const masters = all.filter((e) => !e.isRecurrenceException());
  const orphans: ICAL.Event[] = [];
  for (const ex of all.filter((e) => e.isRecurrenceException())) {
    const m = masters.find((x) => x.uid === ex.uid);
    if (m) m.relateException(ex);
    else orphans.push(ex); // e.g. invited to one occurrence of someone else's series
  }

  const out: CalEvent[] = [];
  const cancelled = (c: ICAL.Component) => String(c.getFirstPropertyValue("status") ?? "").toUpperCase() === "CANCELLED";
  const tzOf = (ev: ICAL.Event, prop: "dtstart" | "dtend") => (ev.component.getFirstProperty(prop)?.getParameter("tzid") as string | undefined) ?? null;
  const push = (title: string, loc: string | null, s: ICAL.Time, e: ICAL.Time | null, hint: string | null) => {
    const start = toDate(s, hint);
    const end = e ? toDate(e, hint) : null;
    if ((end ?? start) < from || start > to) return;
    out.push({ title: title || "(no title)", location: loc, start, end, allDay: s.isDate, day: s.isDate ? s.toString().slice(0, 10) : null });
  };
  for (const ev of [...masters, ...orphans]) {
    if (cancelled(ev.component)) continue;
    if (!ev.isRecurring() || orphans.includes(ev)) {
      push(ev.summary, ev.location || null, ev.startDate, ev.endDate, tzOf(ev, "dtstart"));
      continue;
    }
    const it = ev.iterator();
    const hint = tzOf(ev, "dtstart");
    // Rough bounds with a day of slack (zones are at most ±14 h); exact checks happen in push().
    const lead = from.getTime() - 2 * 86400e3 - (ev.endDate.toJSDate().getTime() - ev.startDate.toJSDate().getTime());
    const horizon = to.getTime() + 2 * 86400e3;
    let next: ICAL.Time | null;
    while ((next = it.next())) {
      if (Date.now() > deadline) {
        truncated = true;
        break;
      }
      const rough = Date.UTC(next.year, next.month - 1, next.day, next.hour, next.minute);
      if (rough < lead) continue; // cheap skip through a long history
      if (rough > horizon) break;
      const occ = ev.getOccurrenceDetails(next);
      if (cancelled(occ.item.component)) continue;
      push(occ.item.summary, occ.item.location || null, occ.startDate, occ.endDate, tzOf(occ.item, "dtstart") ?? hint);
    }
  }
  const result: ParsedEvents = out.sort((a, b) => a.start.getTime() - b.start.getTime()).slice(0, MAX_EVENTS);
  result.truncated = truncated;
  return result;
}
