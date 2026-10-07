/** Note text rules shared by the app, the family link page and the renderer (no server deps). */

export const NOTE_MAX = 140;
export const AUTHOR_MAX = 30;
/** Doodles are drawn at the frame's note shape (5:3) and stored as black-on-white PNGs. */
export const DOODLE_W = 750;
export const DOODLE_H = 450;
/** Upper bound for the PNG data URL a pad sends (a busy drawing is ~60 KB). */
export const DOODLE_MAX_CHARS = 700_000; // under the 1 MB server-action body limit
/** How long a note stays on the frame. */
export const NOTE_LIFETIMES = [
  { id: "1d", label: "1 day", ms: 86_400_000 },
  { id: "1w", label: "1 week", ms: 7 * 86_400_000 },
  { id: "never", label: "Until removed", ms: null },
] as const;
export type NoteLifetime = (typeof NOTE_LIFETIMES)[number]["id"];

/**
 * Plain text the panel can draw: no emoji (Literata has no glyphs for them, they'd show as boxes),
 * no control characters, single spaces. Returns "" if nothing drawable is left.
 */
export function cleanNoteText(s: unknown, max: number): string {
  if (typeof s !== "string") return "";
  return s
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{20E3}]/gu, "")
    .replace(/[\p{Cc}\p{Cf}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max)
    .trim();
}

/** Family-link notes can't be permanent: at most a week. */
export const FAMILY_LIFETIMES = NOTE_LIFETIMES.filter((l) => l.ms !== null);

export function expiryFor(lifetime: unknown, allowed: readonly (typeof NOTE_LIFETIMES)[number][] = NOTE_LIFETIMES): string | null {
  const l = allowed.find((x) => x.id === lifetime) ?? NOTE_LIFETIMES[1];
  return l.ms === null ? null : new Date(Date.now() + l.ms).toISOString();
}

/** When a note comes down, as a date: "Sun, Oct 11, 9:41 PM". */
export function noteUntil(at: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(at));
}

/** "5:12 PM" today, "Fri" within the week, "Sep 22" older, in the frame owner's time zone. */
export function noteWhen(created: string, timeZone: string, now = new Date()): string {
  const at = new Date(created);
  const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(d);
  if (day(at) === day(now)) return new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(at);
  if (now.getTime() - at.getTime() < 6 * 86_400_000) return new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(at);
  return new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric" }).format(at);
}

/** A message time for conversation threads: "9:41 PM" today, "Mon 9:41 PM" this week, else "Oct 2, 9:41 PM". */
export function chatWhen(created: string, timeZone: string, now = new Date()): string {
  const at = new Date(created);
  const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(d);
  const time = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(at);
  if (day(at) === day(now)) return time;
  if (now.getTime() - at.getTime() < 6 * 86_400_000) return `${new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(at)} ${time}`;
  return `${new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric" }).format(at)}, ${time}`;
}
