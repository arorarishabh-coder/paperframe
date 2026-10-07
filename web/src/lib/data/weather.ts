import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { aqiLabel, aqiShort, uvLabel } from "@/render/weather-codes";
import { moonName, moonPhase } from "@/lib/moon";
import type { Now, WeatherData } from "@/render/types";
import { weatherText, type WeatherText } from "./ai";

/** Open-Meteo (no key; non-commercial use). One snapshot per rounded location + unit system. */
export type Units = "imperial" | "metric";
export const locKey = (lat: number, lon: number, units: Units) => `${lat.toFixed(2)},${lon.toFixed(2)},${units}`;

type Snapshot = {
  fetched_at: string;
  timezone: string;
  current: { temperature_2m: number; apparent_temperature: number; weather_code: number; is_day: number; relative_humidity_2m: number; wind_speed_10m: number; wind_direction_10m: number; uv_index?: number };
  hourly: { time: string[]; temperature_2m: number[]; weather_code: number[]; is_day: number[]; precipitation_probability: number[] };
  daily: { time: string[]; temperature_2m_max: number[]; temperature_2m_min: number[]; weather_code: number[]; precipitation_probability_max: number[]; sunset: string[]; sunrise?: string[]; uv_index_max: number[] };
  aqi: number | null;
  pollen?: { value: number; label: string } | null; // today's highest pollen index (Google Pollen API, when a key is set)
  text: WeatherText | null;
};

async function getJson(url: string) {
  const res = await fetch(url, { signal: AbortSignal.timeout(15000), cache: "no-store" });
  if (!res.ok) throw new Error(`${new URL(url).host}: HTTP ${res.status}`);
  return res.json();
}

/**
 * Today's pollen (Google Pollen API; US coverage). Only with GOOGLE_POLLEN_KEY set; the highest of
 * grass, tree and weed: index 0–5 with Google's category ("Low", "Moderate", "High"…).
 */
async function fetchPollen(lat: number, lon: number): Promise<{ value: number; label: string } | null> {
  const key = process.env.GOOGLE_POLLEN_KEY;
  if (!key) return null;
  const body = await getJson(`https://pollen.googleapis.com/v1/forecast:lookup?key=${encodeURIComponent(key)}&location.latitude=${lat}&location.longitude=${lon}&days=1&plantsDescription=false`);
  const types = (body?.dailyInfo?.[0]?.pollenTypeInfo ?? []) as { indexInfo?: { value?: number; category?: string } }[];
  const top = types.map((t) => t.indexInfo).filter((i): i is { value: number; category: string } => typeof i?.value === "number" && typeof i?.category === "string").sort((a, b) => b.value - a.value)[0];
  return top ? { value: top.value, label: top.value === 0 ? "None" : top.category.replace(/^Very\s+/i, "V. ") } : null;
}

export async function fetchSnapshot(lat: number, lon: number, units: Units): Promise<Snapshot> {
  const unitParams = units === "imperial" ? "&temperature_unit=fahrenheit&wind_speed_unit=mph" : "&wind_speed_unit=kmh";
  const [fc, air] = await Promise.all([
    getJson(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
        "&current=temperature_2m,apparent_temperature,weather_code,is_day,relative_humidity_2m,wind_speed_10m,wind_direction_10m,uv_index" +
        "&hourly=temperature_2m,weather_code,is_day,precipitation_probability" +
        "&daily=temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max,sunrise,sunset,uv_index_max" +
        `&timezone=auto&forecast_days=8&forecast_hours=12${unitParams}`,
    ),
    getJson(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=us_aqi`).catch(() => null),
  ]);
  const pollen = await fetchPollen(lat, lon).catch(() => null);
  return { fetched_at: new Date().toISOString(), timezone: fc.timezone, current: fc.current, hourly: fc.hourly, daily: fc.daily, aqi: air?.current?.us_aqi ?? null, pollen, text: null };
}

/** Facts for the AI outlook: only numbers from the forecast. */
function factsFor(s: Snapshot, units: Units): string {
  const u = units === "imperial" ? "°F" : "°C";
  const hours = s.hourly.time.slice(0, 12).map((t, i) => `${t.slice(11, 16)} ${Math.round(s.hourly.temperature_2m[i])}${u} code ${s.hourly.weather_code[i]} rain ${s.hourly.precipitation_probability[i] ?? 0}%`);
  return [
    `Now: ${Math.round(s.current.temperature_2m)}${u}, feels ${Math.round(s.current.apparent_temperature)}${u}, WMO code ${s.current.weather_code}, humidity ${s.current.relative_humidity_2m}%, wind ${Math.round(s.current.wind_speed_10m)} ${units === "imperial" ? "mph" : "km/h"}, UV ${s.current.uv_index ?? "n/a"}.`,
    `Today: high ${Math.round(s.daily.temperature_2m_max[0])}${u}, low ${Math.round(s.daily.temperature_2m_min[0])}${u}, rain chance ${s.daily.precipitation_probability_max[0] ?? 0}%.`,
    `US AQI: ${s.aqi ?? "unknown"}${s.aqi != null ? ` (${aqiLabel(s.aqi)})` : ""}.`,
    `Next hours (local time): ${hours.join("; ")}.`,
    "WMO codes: 0 clear, 1-3 partly cloudy/overcast, 45/48 fog, 51-57 drizzle, 61-67 rain, 71-77 snow, 80-82 showers, 95+ thunderstorms.",
  ].join("\n");
}

/** Refresh every distinct location that users have set. Called by the weather job. */
export async function refreshAllWeather(opts: { userId?: string; force?: boolean } = {}): Promise<{ refreshed: number; skipped: number; succeeded: number; errors: string[] }> {
  const maxAgeMin = opts.force ? 0 : 30;
  const db = createAdminClient();
  let userQuery = db.from("settings").select("lat, lon, units").not("lat", "is", null);
  if (opts.userId) userQuery = userQuery.eq("user_id", opts.userId);
  const { data: users } = await userQuery;
  const keys = new Map<string, { lat: number; lon: number; units: Units }>();
  for (const u of users ?? []) keys.set(locKey(u.lat, u.lon, u.units), { lat: u.lat, lon: u.lon, units: u.units });

  let refreshed = 0;
  let skipped = 0;
  const errors: string[] = [];
  for (const [key, loc] of keys) {
    const { data: existing } = await db.from("weather_snapshots").select("fetched_at, data").eq("loc_key", key).maybeSingle();
    if (existing && Date.now() - new Date(existing.fetched_at).getTime() < maxAgeMin * 60_000) {
      skipped++;
      continue;
    }
    try {
      const snap = await fetchSnapshot(loc.lat, loc.lon, loc.units);
      // The AI outlook is refreshed at most every 6 hours per place (PRD §5); otherwise reuse it.
      const prev = existing?.data as Snapshot | undefined;
      const prevTextAge = prev?.text ? Date.now() - new Date((prev as Snapshot & { text_at?: string }).text_at ?? 0).getTime() : Infinity;
      let textAt = (prev as (Snapshot & { text_at?: string }) | undefined)?.text_at;
      if (prev?.text && prevTextAge < 6 * 3600_000 && !opts.force) snap.text = prev.text;
      else {
        try {
          snap.text = await weatherText(factsFor(snap, loc.units));
          textAt = new Date().toISOString();
        } catch (e) {
          errors.push(`${key} ai: ${(e as Error).message}`);
          snap.text = prev?.text ?? null;
        }
      }
      await db.from("weather_snapshots").upsert({ loc_key: key, data: { ...snap, text_at: textAt }, fetched_at: snap.fetched_at });
      refreshed++;
    } catch (e) {
      errors.push(`${key}: ${(e as Error).message}`);
    }
  }
  // Snapshots for places nobody uses any more (a user moved or left) are removed (QA-87).
  if (!opts.userId) {
    const { data: stored } = await db.from("weather_snapshots").select("loc_key");
    const orphans = (stored ?? []).map((r) => r.loc_key as string).filter((k) => !keys.has(k));
    if (orphans.length) await db.from("weather_snapshots").delete().in("loc_key", orphans);
  }
  return { refreshed, skipped, succeeded: refreshed + skipped, errors };
}

// ---------------------------------------------------------------- shaping for the renderer
const hourLabel = (iso: string) => {
  const h = Number(iso.slice(11, 13));
  return `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;
};
const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export async function loadSnapshot(lat: number, lon: number, units: Units): Promise<Snapshot | null> {
  const { data } = await createAdminClient().from("weather_snapshots").select("data").eq("loc_key", locKey(lat, lon, units)).maybeSingle();
  return (data?.data as Snapshot | undefined) ?? null;
}

/** The snapshot's local "YYYY-MM-DDTHH" for now, to find the current hour and today (QA-74). */
function localNow(tz: string) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).map((x) => [x.type, x.value]),
  );
  return { day: `${p.year}-${p.month}-${p.day}`, hour: `${p.year}-${p.month}-${p.day}T${p.hour}` };
}
const indexFrom = (list: string[], key: string) => Math.max(0, list.findIndex((t) => t >= key));

/** Too old to call "now" (e.g. an Open-Meteo outage): treat as no weather rather than mislabel it. */
export const isUsable = (s: Snapshot) => Date.now() - new Date(s.fetched_at).getTime() < 3 * 3600_000 && localNow(s.timezone).day <= (s.daily.time.at(-1) ?? "");

export function nowFrom(s: Snapshot, units: Units): Now {
  const today = indexFrom(s.daily.time, localNow(s.timezone).day);
  return {
    temp: s.current.temperature_2m,
    code: s.current.weather_code,
    isDay: !!s.current.is_day,
    hi: s.daily.temperature_2m_max[today],
    lo: s.daily.temperature_2m_min[today],
    unit: units === "imperial" ? "F" : "C",
  };
}

export function weatherDataFrom(s: Snapshot, units: Units, city: string, clock: WeatherData["clock"]): WeatherData {
  const updated = new Date(s.fetched_at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: s.timezone });
  const [time, ampm] = updated.split(" ");
  const here = localNow(s.timezone);
  const h0 = indexFrom(s.hourly.time, here.hour);
  const d0 = indexFrom(s.daily.time, here.day);
  const hourly = s.hourly.time.slice(h0, h0 + 8).map((t, k) => ({ t, i: h0 + k })).map(({ t, i }, k) => ({
    // Design style: "Now", "9 AM", "10", "11", "12 PM", "1"… (AM/PM on the first hour and at noon/midnight).
    label: k === 0 ? "Now" : k === 1 || Number(t.slice(11, 13)) % 12 === 0 ? hourLabel(t) : String(Number(t.slice(11, 13)) % 12 || 12),
    temp: s.hourly.temperature_2m[i],
    code: s.hourly.weather_code[i],
    isDay: !!s.hourly.is_day[i],
  }));
  const daily = s.daily.time.slice(d0, d0 + 7).map((d, k) => ({ d, i: d0 + k })).map(({ d, i }, k) => ({
    day: k === 0 ? "Today" : DAY[new Date(`${d}T12:00:00Z`).getUTCDay()],
    hi: s.daily.temperature_2m_max[i],
    lo: s.daily.temperature_2m_min[i],
    code: s.daily.weather_code[i],
    precip: s.daily.precipitation_probability_max[i] ?? 0,
  }));
  const compass = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(s.current.wind_direction_10m / 45) % 8];
  const clockOf = (iso: string | undefined) => (iso ? `${Number(iso.slice(11, 13)) % 12 || 12}:${iso.slice(14, 16)}` : null); // local ISO, e.g. 2026-09-27T19:07
  const sunset = clockOf(s.daily.sunset[d0]) ?? "—";
  const sunrise = clockOf(s.daily.sunrise?.[d0]);
  const moon = moonPhase();
  return {
    city: city.split(",")[0],
    clock: { ...clock, time, ampm },
    current: { ...nowFrom(s, units), feelsLike: s.current.apparent_temperature },
    outlook: s.text?.outlook ?? "",
    hourly,
    daily,
    details: [
      { label: "Wind", value: `${Math.round(s.current.wind_speed_10m)} ${units === "imperial" ? "mph" : "km/h"} ${compass}` },
      { label: "Humidity", value: `${Math.round(s.current.relative_humidity_2m)}%` },
      { label: "UV max", value: uvLabel(s.daily.uv_index_max[d0] ?? s.current.uv_index ?? 0) },
      { label: "Air", value: s.aqi != null ? `${Math.round(s.aqi)} ${aqiShort(s.aqi)}` : "—" },
      ...(s.pollen ? [{ label: "Pollen", value: s.pollen.label }] : []),
      sunrise ? { label: "Sun", value: `${sunrise} · ${sunset}`, sun: true } : { label: "Sunset", value: sunset },
      { label: "Moon", value: moonName(moon), moon },
    ],
  };
}
