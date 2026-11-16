import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

export type Settings = {
  user_id: string;
  timezone: string;
  page_order: string[];
  pages_enabled: string[];
  auto_advance: boolean;
  word_between: boolean; // the Word page between every other page (0053)
  page_dwell_sec: number;
  photo_interval_sec: number;
  pinned_photo_id: string | null;
  quiet_start: string | null;
  quiet_end: string | null;
  city: string | null;
  lat: number | null;
  lon: number | null;
  units: "imperial" | "metric";
  quote_style: "motivating" | "romantic" | "mixed";
  ai_tone: string;
  world_clocks: unknown; // [{label, tz}], validated by cleanWorldClocks
  weather_art: "cat" | "icon";
  trash_day: number | null;
  recycling_day: number | null;
  recycling_every: number;
  recycling_anchor: string | null;
  sports_teams: unknown; // [{league, id?, name, abbr}], validated by cleanTeams
  events_place: unknown; // {label, lat, lon} or null (the weather city)
  events_radius: number;
  events_types: string[];
  events_when: string;
  events_keywords: string[];
  events_family: boolean;
};

/** Every user gets a settings row with the schema defaults the first time we see them. Idempotent. */
export async function ensureSettings(userId: string): Promise<Settings> {
  const db = createAdminClient();
  await db.from("settings").upsert({ user_id: userId }, { onConflict: "user_id", ignoreDuplicates: true });
  const { data, error } = await db.from("settings").select("*").eq("user_id", userId).single();
  if (error || !data) throw new Error(`settings for ${userId}: ${error?.message}`);
  return data as Settings;
}
