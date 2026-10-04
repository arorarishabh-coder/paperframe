/** Parser check for the calendar integration: recurrence, exceptions, all-day, cancelled, window, zones.
 * Run with TZ=UTC too (Vercel's zone): results must not depend on the machine's zone. */
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseIcs } from "../src/lib/data/calendar-ics";

let fail = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (!ok) fail++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
};
const ics = readFileSync(path.join(process.cwd(), "fixtures", "calendar-test.ics"), "utf8");
const ev = parseIcs(ics, new Date("2026-10-04T00:00:00Z"), new Date("2026-10-27T00:00:00Z"));
const titles = ev.map((e) => `${e.title}@${e.start.toISOString()}`);
const standups = ev.filter((e) => e.title.startsWith("Team standup"));
check("weekly standup expanded, Oct 12 skipped (EXDATE)", standups.length === 3 && !titles.some((t) => t.includes("2026-10-12")), titles.join(" | "));
check("time zone applied: 9:00 Chicago (CDT) = 14:00 UTC", standups[0].start.toISOString() === "2026-10-05T14:00:00.000Z", standups[0].start.toISOString());
check("moved instance uses its new time and title", standups.some((e) => e.title === "Team standup (moved)" && e.start.toISOString() === "2026-10-19T15:30:00.000Z"));
const bday = ev.find((e) => e.title === "Ava's birthday");
check("all-day event keeps its calendar date", !!bday && bday.allDay && bday.day === "2026-10-07", JSON.stringify(bday));
check("cancelled event dropped", !ev.some((e) => e.title === "Dentist"));
check("event outside the window dropped", !ev.some((e) => e.title === "Far future"));
check("sorted by start", ev.every((e, i) => i === 0 || ev[i - 1].start <= e.start));

// QA 2026-10-04 cases: old long-running series, floating + undefined zones read in the user's zone,
// an invited single instance without its series, a feed redefining a zone can't leak into the next.
const cal = (body: string) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//t//EN\r\n${body.trim().split("\n").map((l) => l.trim()).join("\r\n")}\r\nEND:VCALENDAR\r\n`;
const win = [new Date("2026-10-04T00:00:00Z"), new Date("2026-10-18T00:00:00Z")] as const;
const old = parseIcs(cal(`BEGIN:VEVENT
UID:gym@t
SUMMARY:Gym
DTSTART;TZID=America/Chicago:20150105T060000
DTEND;TZID=America/Chicago:20150105T070000
RRULE:FREQ=DAILY
END:VEVENT`), ...win, "America/Chicago");
check("daily series started in 2015 still expands (no step cap)", old.length === 14 && old[0].start.toISOString() === "2026-10-04T11:00:00.000Z", `${old.length} · ${old[0]?.start.toISOString()}`);
const floating = parseIcs(cal(`BEGIN:VEVENT
UID:f@t
SUMMARY:Floating
DTSTART:20261006T090000
DTEND:20261006T100000
END:VEVENT
BEGIN:VEVENT
UID:u@t
SUMMARY:Undefined zone
DTSTART;TZID=Mars/Olympus:20261006T090000
END:VEVENT
BEGIN:VEVENT
UID:i@t
SUMMARY:IANA zone, no VTIMEZONE
DTSTART;TZID=Asia/Tokyo:20261006T090000
END:VEVENT`), ...win, "America/Chicago");
const at = (t: string) => floating.find((e) => e.title === t)?.start.toISOString();
check("floating time is read in the user's zone (9:00 CDT = 14:00Z)", at("Floating") === "2026-10-06T14:00:00.000Z", at("Floating"));
check("unknown zone falls back to the user's zone", at("Undefined zone") === "2026-10-06T14:00:00.000Z", at("Undefined zone"));
check("IANA zone without VTIMEZONE uses Intl (9:00 JST = 00:00Z)", at("IANA zone, no VTIMEZONE") === "2026-10-06T00:00:00.000Z", at("IANA zone, no VTIMEZONE"));
const orphan = parseIcs(cal(`BEGIN:VEVENT
UID:series-owned-by-someone-else@t
RECURRENCE-ID:20261008T150000Z
SUMMARY:Design review (one instance)
DTSTART:20261008T150000Z
DTEND:20261008T160000Z
END:VEVENT`), ...win);
check("invited single instance (no series in file) is kept", orphan.length === 1 && orphan[0].title === "Design review (one instance)");
const evil = cal(`BEGIN:VTIMEZONE
TZID:Custom Zone
BEGIN:STANDARD
TZOFFSETFROM:+0000
TZOFFSETTO:+0000
DTSTART:19700101T000000
END:STANDARD
END:VTIMEZONE
BEGIN:VEVENT
UID:e@t
SUMMARY:x
DTSTART;TZID=Custom Zone:20261006T090000
END:VEVENT`);
parseIcs(evil, ...win, "America/Chicago");
const after = parseIcs(cal(`BEGIN:VEVENT
UID:a@t
SUMMARY:Next feed
DTSTART;TZID=Custom Zone:20261006T090000
END:VEVENT`), ...win, "America/Chicago");
check("one feed's zones don't leak into the next feed", after[0]?.start.toISOString() === "2026-10-06T14:00:00.000Z", after[0]?.start.toISOString());
const span = parseIcs(cal(`BEGIN:VEVENT
UID:v@t
SUMMARY:Vacation
DTSTART;VALUE=DATE:20261001
DTEND;VALUE=DATE:20261009
END:VEVENT`), ...win);
check("multi-day all-day event that started earlier is kept, UTC-midnight bounds", span.length === 1 && span[0].day === "2026-10-01" && span[0].end?.toISOString() === "2026-10-09T00:00:00.000Z");

// A feed full of long series stops within its budget and says so (never blocks the shared tick).
const heavy = cal(Array.from({ length: 40 }, (_, i) => `BEGIN:VEVENT
UID:h${i}@t
SUMMARY:Hourly ${i}
DTSTART:20150101T000000Z
DTEND:20150101T001500Z
RRULE:FREQ=HOURLY
END:VEVENT`).join("\n"));
const t0 = Date.now();
const hv = parseIcs(heavy, ...win, "UTC", 1500);
check("a heavy feed stops within its time budget and is flagged", Date.now() - t0 < 4000 && hv.truncated === true, `${Date.now() - t0} ms, ${hv.length} events`);

const google = process.env.CAL_SAMPLE ? readFileSync(process.env.CAL_SAMPLE, "utf8") : null;
if (google) {
  const g = parseIcs(google, new Date(Date.now() - 86400e3), new Date(Date.now() + 120 * 86400e3));
  check("real Google calendar (US holidays) parses", g.length > 0 && g.every((e) => e.allDay), `${g.length} events, first: ${g[0]?.title} ${g[0]?.day}`);
}
console.log(`\n${fail ? "FAILED" : "ok"}`);
process.exitCode = fail ? 1 : 0;
