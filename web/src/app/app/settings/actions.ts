"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { attempt, requireUser, UserError } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { withFreshClaimCode } from "@/lib/device/claim-code";
import { queueRender } from "@/lib/data/queue-render";
import { NEWS_SOURCES } from "@/lib/news-sources";
import { PAGES, TONES } from "@/lib/settings-options";

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export type SettingsInput = {
  city: string | null;
  lat: number | null;
  lon: number | null;
  units: "imperial" | "metric";
  timezone: string;
  page_order: string[];
  pages_enabled: string[];
  auto_advance: boolean;
  word_between: boolean;
  page_dwell_sec: number;
  photo_interval_min: number;
  quiet_enabled: boolean;
  quiet_start: string;
  quiet_end: string;
  quote_style: "motivating" | "romantic" | "mixed";
  ai_tone: string;
  news_sources: string[];
  weather_art: "cat" | "icon";
};

function assertShape(s: unknown): asserts s is SettingsInput {
  const o = s as Record<string, unknown>;
  const ok =
    !!o &&
    typeof o === "object" &&
    ["units", "timezone", "quiet_start", "quiet_end", "quote_style", "ai_tone", "weather_art"].every((k) => typeof o[k] === "string") &&
    ["auto_advance", "quiet_enabled", "word_between"].every((k) => typeof o[k] === "boolean") &&
    ["page_dwell_sec", "photo_interval_min"].every((k) => typeof o[k] === "number") &&
    ["page_order", "pages_enabled", "news_sources"].every((k) => Array.isArray(o[k]) && (o[k] as unknown[]).every((x) => typeof x === "string")) &&
    (o.city === null || typeof o.city === "string") &&
    (o.lat === null || typeof o.lat === "number") &&
    (o.lon === null || typeof o.lon === "number");
  if (!ok) throw new UserError("Invalid settings. Reload the page and try again.");
}

function validate(s: SettingsInput) {
  const fail = (m: string) => {
    throw new UserError(m);
  };
  if (!["imperial", "metric"].includes(s.units)) fail("Choose °F or °C.");
  if (!Intl.supportedValuesOf("timeZone").includes(s.timezone)) fail("Choose a time zone from the list.");
  if (s.page_order.length !== PAGES.length || !PAGES.every((p) => s.page_order.includes(p))) fail("Page order is incomplete.");
  if (!s.pages_enabled.length) fail("Keep at least one page on the frame.");
  if (!s.pages_enabled.every((p) => (PAGES as readonly string[]).includes(p))) fail("Unknown page.");
  if (!Number.isInteger(s.page_dwell_sec) || s.page_dwell_sec < 30 || s.page_dwell_sec > 120) fail("Seconds per page must be 30–120.");
  if (!Number.isInteger(s.photo_interval_min) || s.photo_interval_min < 1 || s.photo_interval_min > 240) fail("Photo change interval must be 1–240 minutes.");
  if (s.quiet_enabled && (!HHMM.test(s.quiet_start) || !HHMM.test(s.quiet_end) || s.quiet_start === s.quiet_end)) fail("Quiet hours need two different times.");
  if (!["motivating", "romantic", "mixed"].includes(s.quote_style)) fail("Choose a caption style.");
  if (!["cat", "icon"].includes(s.weather_art)) fail("Choose a weather picture.");
  if (!(TONES as readonly string[]).includes(s.ai_tone)) fail("Choose a tone.");
  if (s.city !== null && (s.city.length > 120 || s.lat === null || s.lon === null || Math.abs(s.lat) > 90 || Math.abs(s.lon) > 180)) fail("Pick your city from the search results.");
  const known = NEWS_SOURCES.map((n) => n.id) as string[];
  if (!s.news_sources.every((id) => known.includes(id))) fail("Unknown news source.");
}

export async function saveSettings(input: SettingsInput) {
  return attempt(async () => {
    assertShape(input);
    validate(input);
    const { supabase, user } = await requireUser();
    const { error } = await supabase
      .from("settings")
      .update({
        city: input.city,
        lat: input.lat,
        lon: input.lon,
        units: input.units,
        timezone: input.timezone,
        page_order: input.page_order,
        pages_enabled: input.pages_enabled,
        auto_advance: input.auto_advance,
        word_between: input.word_between,
        page_dwell_sec: input.page_dwell_sec,
        photo_interval_sec: input.photo_interval_min * 60,
        quiet_start: input.quiet_enabled ? input.quiet_start : null,
        quiet_end: input.quiet_enabled ? input.quiet_end : null,
        quote_style: input.quote_style,
        ai_tone: input.ai_tone,
        weather_art: input.weather_art,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", user.id);
    if (error) throw new UserError("Couldn't save your settings. Try again.");

    const rows = NEWS_SOURCES.map((n) => ({ user_id: user.id, source: n.id, enabled: input.news_sources.includes(n.id) }));
    const { error: e2 } = await supabase.from("news_prefs").upsert(rows, { onConflict: "user_id,source" });
    if (e2) throw new UserError("Saved settings, but couldn't save news sources. Try again.");
    queueRender(user.id, { weather: true });
    // No revalidate: the form already shows what was saved, and a refresh would hold "Saving…" on screen.
  });
}

export type Place = { label: string; lat: number; lon: number; timezone: string | null };

/** City search via Open-Meteo geocoding (no key). */
export async function findPlaces(query: string) {
  return attempt(async () => {
    await requireUser();
    if (typeof query !== "string") throw new UserError("Invalid search.");
    const q = query.trim().slice(0, 80);
    if (q.length < 2) return [] as Place[];
    const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=en&format=json`, {
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new UserError("City search is unavailable right now. Try again shortly.");
    const body = (await res.json()) as { results?: { name: string; admin1?: string; country?: string; latitude: number; longitude: number; timezone?: string }[] };
    return (body.results ?? []).map<Place>((r) => ({
      label: [r.name, r.admin1, r.country].filter((v, i, all) => v && all.indexOf(v) === i).join(", "), // "Sweden", not "Sweden, Sweden"
      lat: r.latitude,
      lon: r.longitude,
      timezone: r.timezone ?? null,
    }));
  });
}

// ---- People (admins only): the invite list ----
async function requireAdmin() {
  const ctx = await requireUser();
  if (!ctx.isAdmin) throw new UserError("Only the owner can change who has access.");
  return ctx;
}

export async function invite(email: string, note: string) {
  return attempt(async () => {
    await requireAdmin();
    if (typeof email !== "string" || typeof note !== "string") throw new UserError("Invalid request.");
    const e = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new UserError("Enter a valid email address.");
    const { error } = await createAdminClient()
      .from("allowed_emails")
      .upsert({ email: e, note: note.trim().slice(0, 60) || null }, { onConflict: "email" });
    if (error) throw new UserError("Couldn't add that email.");
    revalidatePath("/app/settings");
  });
}

export async function uninvite(email: string) {
  return attempt(async () => {
    await requireAdmin();
    if (typeof email !== "string") throw new UserError("Invalid request.");
    const admin = createAdminClient();
    const e = email.toLowerCase();
    await admin.from("allowed_emails").delete().eq("email", e);
    // D10: their frames stop showing their pages and offer a new code.
    for (let page = 1; ; page++) {
      const { data } = await admin.auth.admin.listUsers({ page, perPage: 200 });
      const match = data?.users.find((u) => u.email?.toLowerCase() === e);
      if (match) {
        const { data: frames } = await admin.from("devices").select("id").eq("user_id", match.id);
        for (const f of frames ?? []) {
          await withFreshClaimCode((code, expiresAt) =>
            admin.from("devices").update({ user_id: null, claimed_at: null, claim_code: code, claim_expires_at: expiresAt, net: null, time_ok: null }).eq("id", f.id),
          );
        }
        break;
      }
      if (!data || data.users.length < 200) break;
    }
    revalidatePath("/app/settings");
  });
}

// ---- Account ----
/** PRD §9: delete account wipes stored photos and every row; frames are released with a new code. */
export async function deleteAccount(confirmText: string) {
  const res = await attempt(async () => {
    if (typeof confirmText !== "string" || confirmText.trim().toLowerCase() !== "delete") throw new UserError('Type "delete" to confirm.');
    const { supabase, user } = await requireUser();
    const admin = createAdminClient();

    for (const bucket of ["photos", "renders"]) {
      // Storage has no recursive delete: list this user's folder tree and remove every file.
      const files: string[] = [];
      const walk = async (prefix: string) => {
        for (let offset = 0; ; offset += 1000) {
          const { data } = await admin.storage.from(bucket).list(prefix, { limit: 1000, offset });
          for (const f of data ?? []) {
            const path = `${prefix}/${f.name}`;
            if (f.id) files.push(path);
            else await walk(path);
          }
          if (!data || data.length < 1000) break;
        }
      };
      await walk(user.id);
      for (let i = 0; i < files.length; i += 100) await admin.storage.from(bucket).remove(files.slice(i, i + 100));
    }
    const { data: frames } = await admin.from("devices").select("id").eq("user_id", user.id);
    for (const f of frames ?? []) {
      await withFreshClaimCode((code, expiresAt) =>
        admin.from("devices").update({ user_id: null, claimed_at: null, claim_code: code, claim_expires_at: expiresAt, net: null, time_ok: null }).eq("id", f.id),
      );
    }
    const { error } = await admin.auth.admin.deleteUser(user.id); // cascades settings, photos, holdings, prefs, history, renders
    if (error) throw new UserError("Couldn't delete your account. Try again.");
    await supabase.auth.signOut();
  });
  if (res.error) return res;
  redirect("/login");
}
