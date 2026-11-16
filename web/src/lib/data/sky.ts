import { Body, Constellation, Equator, Horizon, Illumination, MakeTime, MoonPhase, Observer, SearchAltitude, SearchLocalSolarEclipse, SearchLunarEclipse, SearchRiseSet } from "astronomy-engine";
import type { SkyData } from "@/render/types";

/**
 * Night sky tonight (user ask 2026-11-16), worked out on the server from the frame's location with
 * astronomy-engine (MIT, no API, no network). Drawn once a day with the morning tick.
 */

/** The UTC instant of a local wall-clock time ("2026-11-16", 19) in a time zone. */
export function zonedInstant(localDate: string, hour: number, timeZone: string, minute = 0): Date {
  const [y, m, d] = localDate.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d, hour, minute);
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date(guess))
      .map((x) => [x.type, x.value]),
  );
  const shown = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute));
  return new Date(guess - (shown - guess));
}

const clock = (d: Date | null | undefined, timeZone: string) =>
  d ? new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(d) : null;

const DIRS = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];
export const compass = (az: number) => DIRS[Math.round((((az % 360) + 360) % 360) / 45) % 8];
export const height = (alt: number) => (alt >= 60 ? "high overhead" : alt >= 30 ? "halfway up" : alt >= 12 ? "low" : "very low");

/** Bright stars (J2000 right ascension in hours, declination in degrees). Precession is a fraction of a degree here: fine for "look east, halfway up". */
const STARS: { name: string; ra: number; dec: number }[] = [
  { name: "Sirius", ra: 6.7525, dec: -16.716 },
  { name: "Arcturus", ra: 14.261, dec: 19.182 },
  { name: "Vega", ra: 18.6156, dec: 38.784 },
  { name: "Capella", ra: 5.2782, dec: 45.998 },
  { name: "Rigel", ra: 5.2423, dec: -8.202 },
  { name: "Procyon", ra: 7.655, dec: 5.225 },
  { name: "Betelgeuse", ra: 5.9195, dec: 7.407 },
  { name: "Altair", ra: 19.8464, dec: 8.868 },
  { name: "Aldebaran", ra: 4.5987, dec: 16.509 },
  { name: "Spica", ra: 13.4199, dec: -11.161 },
  { name: "Antares", ra: 16.4901, dec: -26.432 },
  { name: "Pollux", ra: 7.7553, dec: 28.026 },
  { name: "Fomalhaut", ra: 22.9608, dec: -29.622 },
  { name: "Deneb", ra: 20.6905, dec: 45.28 },
  { name: "Regulus", ra: 10.1395, dec: 11.967 },
  { name: "Polaris", ra: 2.5303, dec: 89.264 },
];

const PLANETS: { body: Body; name: string }[] = [
  { body: Body.Mercury, name: "Mercury" },
  { body: Body.Venus, name: "Venus" },
  { body: Body.Mars, name: "Mars" },
  { body: Body.Jupiter, name: "Jupiter" },
  { body: Body.Saturn, name: "Saturn" },
];

/** Major annual meteor showers: peak month/day and the rate in a dark sky (IMO typical ZHR, rounded). */
const SHOWERS: { name: string; m: number; d: number; rate: number }[] = [
  { name: "Quadrantid", m: 1, d: 3, rate: 80 },
  { name: "Lyrid", m: 4, d: 22, rate: 18 },
  { name: "Eta Aquariid", m: 5, d: 6, rate: 40 },
  { name: "Perseid", m: 8, d: 12, rate: 100 },
  { name: "Orionid", m: 10, d: 21, rate: 20 },
  { name: "Leonid", m: 11, d: 17, rate: 15 },
  { name: "Geminid", m: 12, d: 14, rate: 120 },
  { name: "Ursid", m: 12, d: 22, rate: 10 },
];

export function moonPhaseName(angle: number): string {
  const a = ((angle % 360) + 360) % 360;
  if (a < 10 || a >= 350) return "New moon";
  if (a < 80) return "Waxing crescent";
  if (a < 100) return "First quarter";
  if (a < 170) return "Waxing gibbous";
  if (a < 190) return "Full moon";
  if (a < 260) return "Waning gibbous";
  if (a < 280) return "Last quarter";
  return "Waning crescent";
}

function showerNote(localDate: string): string | null {
  const [y, m, d] = localDate.split("-").map(Number);
  const today = Date.UTC(y, m - 1, d);
  for (const s of SHOWERS) {
    for (const yy of [y - 1, y, y + 1]) {
      const days = Math.round((Date.UTC(yy, s.m - 1, s.d) - today) / 86_400_000);
      if (days < -1 || days > 2) continue;
      const when = days === 0 ? "peaks tonight" : days === 1 ? "peaks tomorrow night" : days === -1 ? "peaked last night, still active" : "peaks in 2 nights";
      return `${s.name} meteor shower ${when}: up to about ${s.rate} an hour in a dark sky, best after midnight`;
    }
  }
  return null;
}

function eclipseNote(start: Date, observer: Observer, timeZone: string): string | null {
  const soon = (t: Date) => t.getTime() - start.getTime() < 3 * 86_400_000 && t.getTime() > start.getTime() - 6 * 3600_000;
  const lunar = SearchLunarEclipse(start);
  if (soon(lunar.peak.date)) {
    const moon = Equator(Body.Moon, lunar.peak, observer, true, true);
    if (Horizon(lunar.peak, observer, moon.ra, moon.dec, "normal").altitude > 0)
      return `${lunar.kind[0].toUpperCase()}${lunar.kind.slice(1)} lunar eclipse, deepest ${new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", hour: "numeric", minute: "2-digit" }).format(lunar.peak.date)}`;
  }
  const solar = SearchLocalSolarEclipse(start, observer);
  if (soon(solar.peak.time.date) && solar.peak.altitude > 0)
    return `${solar.kind[0].toUpperCase()}${solar.kind.slice(1)} solar eclipse, peak ${new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", hour: "numeric", minute: "2-digit" }).format(solar.peak.time.date)}. Never look at the Sun without eclipse glasses`;
  return null;
}

/** Tonight's sky for a place and local date. */
export function skyTonight(lat: number, lon: number, timeZone: string, localDate: string, place: string): Omit<SkyData, "clock"> {
  const observer = new Observer(lat, lon, 0);
  const noon = zonedInstant(localDate, 12, timeZone);
  const sunset = SearchRiseSet(Body.Sun, observer, -1, noon, 1)?.date ?? null;
  const dark = SearchAltitude(Body.Sun, observer, -1, noon, 1, -18)?.date ?? null;
  // Drawn for the first whole hour at least 75 minutes after sunset (about 7 PM in November, 10 PM in June).
  const base = sunset ?? zonedInstant(localDate, 19, timeZone);
  const at = new Date(Math.ceil((base.getTime() + 75 * 60_000) / 3600_000) * 3600_000);
  const time = MakeTime(at);

  const objects: SkyData["objects"] = [];
  for (const p of PLANETS) {
    const eq = Equator(p.body, time, observer, true, true);
    const h = Horizon(time, observer, eq.ra, eq.dec, "normal");
    if (h.altitude < 5) continue;
    const mag = Illumination(p.body, time).mag;
    if (p.body === Body.Mercury && (h.altitude < 8 || mag > 1)) continue; // usually lost in twilight
    objects.push({ name: p.name, kind: "planet", az: h.azimuth, alt: h.altitude, dir: compass(h.azimuth), note: Constellation(eq.ra, eq.dec).name });
  }
  const meq = Equator(Body.Moon, time, observer, true, true);
  const mh = Horizon(time, observer, meq.ra, meq.dec, "normal");
  if (mh.altitude > 0) objects.push({ name: "Moon", kind: "moon", az: mh.azimuth, alt: mh.altitude, dir: compass(mh.azimuth) });
  const stars = STARS.map((s) => ({ s, h: Horizon(time, observer, s.ra, s.dec, "normal") }))
    .filter(({ h }) => h.altitude >= 15)
    .sort((a, b) => b.h.altitude - a.h.altitude)
    .slice(0, 5);
  for (const { s, h } of stars) objects.push({ name: s.name, kind: "star", az: h.azimuth, alt: h.altitude, dir: compass(h.azimuth), note: Constellation(s.ra, s.dec).name });

  const angle = MoonPhase(time);
  const lit = Math.round(Illumination(Body.Moon, time).phase_fraction * 100);
  // From the time the sky is drawn for: when the Moon is up, when it sets; otherwise when it next rises (QA P1-1).
  const up = mh.altitude > 0;
  const set = up ? (SearchRiseSet(Body.Moon, observer, -1, time, 1)?.date ?? null) : null;
  const rise = up ? null : (SearchRiseSet(Body.Moon, observer, +1, time, 1)?.date ?? null);

  return {
    place,
    at: new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric" }).format(at),
    sunset: clock(sunset, timeZone) ?? "—",
    dark: clock(dark, timeZone),
    moon: {
      phase: lit >= 98 ? "Full moon" : lit <= 2 ? "New moon" : moonPhaseName(angle),
      lit,
      waxing: angle < 180,
      rise: clock(rise, timeZone),
      set: clock(set, timeZone),
      up,
    },
    objects,
    event: eclipseNote(noon, observer, timeZone) ?? showerNote(localDate),
  };
}
