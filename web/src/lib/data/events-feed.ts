/**
 * Local events (2026-10-07): Ticketmaster's Discovery API (free key, 5,000 calls/day) near the
 * frame's city. Curated for a family frame: cancelled shows dropped, repeated showtimes merged,
 * crude or censored titles left out, the most relevant few picked, then shown by date.
 */
const API = "https://app.ticketmaster.com/discovery/v2/events.json";

export const EVENT_TYPES = [
  { id: "music", label: "Music", segment: "Music" },
  { id: "sports", label: "Sports", segment: "Sports" },
  { id: "arts", label: "Arts & theatre", segment: "Arts & Theatre" },
  { id: "family", label: "Family", segment: "Family" },
  { id: "comedy", label: "Comedy", segment: "Arts & Theatre", genre: "Comedy" },
  { id: "film", label: "Film", segment: "Film" },
] as const;
export type EventType = (typeof EVENT_TYPES)[number]["id"];
export const DEFAULT_TYPES: EventType[] = ["music", "sports", "arts", "family"];
export const isEventType = (v: unknown): v is EventType => EVENT_TYPES.some((t) => t.id === v);

export type LocalEvent = {
  name: string;
  date: string; // local "YYYY-MM-DD"
  time: string | null; // local "HH:MM:SS"
  venue: string;
  city: string;
  segment: string; // "Sports"
  genre: string | null; // "Football"
  priceFrom: number | null;
};

type Obj = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : "");

// Titles a family frame shouldn't show: censored words and common crude ones.
const CRUDE = /\*|\b(sex|sexy|xxx|f+u+c+k|shit|bitch|damn|hell yeah|dyke|dikes?|boobs?|strip(per|tease)?|burlesque|drag brunch|nsfw|adults? only|hangover|drunk|booze|cannabis|weed|420)\b/i;
// "21+", "(18+)": a word boundary can't follow "+", so these get their own pattern.
const AGE_GATED = /(^|[^0-9])(18|21)\s?\+/;

/** The type of an event by its Ticketmaster classification. */
function typeOf(segment: string, genre: string | null): EventType | null {
  if (segment === "Arts & Theatre" && genre === "Comedy") return "comedy";
  return EVENT_TYPES.find((t) => t.segment === segment && !("genre" in t))?.id ?? null;
}

export type EventsWhen = "weekend" | "week" | "fortnight";
export const WHEN_LABELS: Record<EventsWhen, string> = { weekend: "This weekend", week: "Next 7 days", fortnight: "Next 14 days" };

/** The UTC instant of a local wall time ("YYYY-MM-DD", hour) in `timeZone`. */
function zoned(dateKey: string, hour: number, timeZone: string): Date {
  const guess = new Date(`${dateKey}T${String(hour).padStart(2, "0")}:00:00Z`);
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(guess).map((x) => [x.type, x.value]));
  const shown = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
  return new Date(guess.getTime() - (shown - guess.getTime())); // shift by the zone's offset at that moment
}

/** The search window: now → +7/+14 days, or the coming weekend (Friday 5 PM → Sunday midnight, local). */
export function windowFor(when: EventsWhen, timeZone: string, now = new Date()): { start: Date; end: Date } {
  if (when !== "weekend") return { start: now, end: new Date(now.getTime() + (when === "fortnight" ? 14 : 7) * 86400e3) };
  const today = new Intl.DateTimeFormat("en-CA", { timeZone }).format(now);
  const wd = new Date(`${today}T12:00:00Z`).getUTCDay(); // 0 Sun … 6 Sat
  const addDays = (k: string, n: number) => new Date(Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10) + n)).toISOString().slice(0, 10);
  const friday = addDays(today, wd === 0 ? -2 : wd === 6 ? -1 : 5 - wd); // this weekend's Friday (already begun on Sat/Sun)
  const start = zoned(friday, 17, timeZone);
  const end = zoned(addDays(friday, 3), 0, timeZone); // Monday 00:00
  return { start: start > now ? start : now, end };
}

/** Events in the window within `radius` miles of (lat, lon), of the chosen types; favourite keywords first. */
export async function fetchEvents(opts: { lat: number; lon: number; radius: number; types: EventType[]; start: Date; end: Date; keywords?: string[]; family?: boolean; max?: number }): Promise<LocalEvent[]> {
  const key = process.env.TICKETMASTER_API_KEY;
  if (!key) return [];
  const iso = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, "Z");
  const max = opts.max ?? 8;
  // Favourites: a small search per keyword (any type), then the most relevant of the chosen types.
  const batches: Obj[][] = [];
  // Spaced out (Ticketmaster allows 5 calls a second). A missing favourite is fine, but a rate
  // limit is not: it throws, so a result without the favourites never gets cached for 6 hours.
  for (const kw of (opts.keywords ?? []).slice(0, 5)) {
    batches.push(await search(key, opts, iso, { keyword: kw, size: "5" }).catch((e: Error) => { if (/HTTP 429/.test(e.message)) throw e; return []; }));
    await pause(250);
  }
  batches.push(await search(key, opts, iso, { size: "100" }));
  const seen = new Set<string>();
  const picked: LocalEvent[] = [];
  for (const [bi, raw] of batches.entries()) {
    const favourite = bi < batches.length - 1;
    for (const e of raw) {
      const ev = curate(e, opts, favourite, seen);
      if (ev) picked.push(ev);
      if (picked.length >= max) break;
    }
    if (picked.length >= max) break;
  }
  return picked.filter((p) => p.date).sort((a, b) => (a.date + (a.time ?? "")).localeCompare(b.date + (b.time ?? "")));
}

export const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function search(key: string, opts: { lat: number; lon: number; radius: number; start: Date; end: Date }, iso: (d: Date) => string, extra: Record<string, string>): Promise<Obj[]> {
  const q = new URLSearchParams({
    apikey: key,
    latlong: `${opts.lat.toFixed(3)},${opts.lon.toFixed(3)}`,
    radius: String(Math.round(opts.radius)),
    unit: "miles",
    sort: "relevance,desc",
    startDateTime: iso(opts.start),
    endDateTime: iso(opts.end),
    locale: "*",
    ...extra,
  });
  const res = await fetch(`${API}?${q}`, { signal: AbortSignal.timeout(15000), cache: "no-store" });
  if (!res.ok) throw new Error(`ticketmaster: HTTP ${res.status}`);
  const body = (await res.json()) as Obj;
  return (((body._embedded as Obj)?.events as Obj[]) ?? []) as Obj[];
}

/** One raw event → a curated one, or null (cancelled, filtered, duplicate, not a chosen type). */
function curate(e: Obj, opts: { types: EventType[]; family?: boolean }, favourite: boolean, seen: Set<string>): LocalEvent | null {
  {
    const dates = (e.dates ?? {}) as Obj;
    if (str((dates.status as Obj)?.code) !== "onsale" && str((dates.status as Obj)?.code) !== "offsale") return null; // cancelled, postponed, rescheduled
    const name = str(e.name).replace(/\s+/g, " ").trim();
    if (!name) return null;
    if (opts.family !== false && (CRUDE.test(name) || AGE_GATED.test(name) || (e.ageRestrictions as Obj)?.legalAgeEnforced === true)) return null;
    const cls = ((e.classifications as Obj[]) ?? [])[0] ?? {};
    const segment = str((cls.segment as Obj)?.name);
    const genreRaw = str((cls.genre as Obj)?.name);
    const genre = genreRaw && genreRaw !== "Undefined" && genreRaw !== "Other" ? genreRaw : null;
    const type = typeOf(segment, genre);
    if (!favourite && (!type || !opts.types.includes(type))) return null; // favourites count whatever their type
    const key2 = name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    if (seen.has(key2)) return null; // the same show at several times: keep the most relevant (first)
    seen.add(key2);
    const start2 = (dates.start ?? {}) as Obj;
    const venue = (((e._embedded as Obj)?.venues as Obj[]) ?? [])[0] ?? {};
    const price = ((e.priceRanges as Obj[]) ?? [])[0];
    const min = typeof price?.min === "number" && price.min > 0 ? price.min : null;
    return {
      name,
      date: str(start2.localDate),
      time: str(start2.localTime) || null,
      venue: str(venue.name).replace(/\s+/g, " ").trim(),
      city: str((venue.city as Obj)?.name),
      segment,
      genre,
      priceFrom: min,
    };
  }
}
