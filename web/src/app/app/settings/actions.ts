"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { attempt, requireUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { CLAIM_TTL_MS, newClaimCode } from "@/lib/device/tokens";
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
  page_dwell_sec: number;
  photo_interval_min: number;
  quiet_enabled: boolean;
  quiet_start: string;
  quiet_end: string;
  quote_style: "motivating" | "romantic" | "mixed";
  ai_tone: string;
  news_sources: string[];
};

function validate(s: SettingsInput) {
  const fail = (m: string) => {
    throw new Error(m);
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
  if (!(TONES as readonly string[]).includes(s.ai_tone)) fail("Choose a tone.");
  if (s.city !== null && (s.city.length > 120 || s.lat === null || s.lon === null || Math.abs(s.lat) > 90 || Math.abs(s.lon) > 180)) fail("Pick your city from the search results.");
  const known = NEWS_SOURCES.map((n) => n.id) as string[];
  if (!s.news_sources.every((id) => known.includes(id))) fail("Unknown news source.");
}

export async function saveSettings(input: SettingsInput) {
  return attempt(async () => {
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
        page_dwell_sec: input.page_dwell_sec,
        photo_interval_sec: input.photo_interval_min * 60,
        quiet_start: input.quiet_enabled ? input.quiet_start : null,
        quiet_end: input.quiet_enabled ? input.quiet_end : null,
        quote_style: input.quote_style,
        ai_tone: input.ai_tone,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", user.id);
    if (error) throw new Error("Couldn't save your settings. Try again.");

    const rows = NEWS_SOURCES.map((n) => ({ user_id: user.id, source: n.id, enabled: input.news_sources.includes(n.id) }));
    const { error: e2 } = await supabase.from("news_prefs").upsert(rows, { onConflict: "user_id,source" });
    if (e2) throw new Error("Saved settings, but couldn't save news sources. Try again.");
    // No revalidate: the form already shows what was saved, and a refresh would hold "Saving…" on screen.
  });
}

export type Place = { label: string; lat: number; lon: number; timezone: string | null };

/** City search via Open-Meteo geocoding (no key). */
export async function findPlaces(query: string) {
  return attempt(async () => {
    await requireUser();
    const q = query.trim().slice(0, 80);
    if (q.length < 2) return [] as Place[];
    const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=en&format=json`, {
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error("City search is unavailable right now. Try again shortly.");
    const body = (await res.json()) as { results?: { name: string; admin1?: string; country?: string; latitude: number; longitude: number; timezone?: string }[] };
    return (body.results ?? []).map<Place>((r) => ({
      label: [r.name, r.admin1, r.country].filter(Boolean).join(", "),
      lat: r.latitude,
      lon: r.longitude,
      timezone: r.timezone ?? null,
    }));
  });
}

// ---- People (admins only): the invite list ----
async function requireAdmin() {
  const ctx = await requireUser();
  if (!ctx.isAdmin) throw new Error("Only the owner can change who has access.");
  return ctx;
}

export async function invite(email: string, note: string) {
  return attempt(async () => {
    await requireAdmin();
    const e = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new Error("Enter a valid email address.");
    const { error } = await createAdminClient()
      .from("allowed_emails")
      .upsert({ email: e, note: note.trim().slice(0, 60) || null }, { onConflict: "email" });
    if (error) throw new Error("Couldn't add that email.");
    revalidatePath("/app/settings");
  });
}

export async function uninvite(email: string) {
  return attempt(async () => {
    await requireAdmin();
    await createAdminClient().from("allowed_emails").delete().eq("email", email.toLowerCase());
    revalidatePath("/app/settings");
  });
}

// ---- Account ----
/** PRD §9: delete account wipes stored photos and every row; frames are released with a new code. */
export async function deleteAccount(confirmText: string) {
  const res = await attempt(async () => {
    if (confirmText.trim().toLowerCase() !== "delete") throw new Error('Type "delete" to confirm.');
    const { supabase, user } = await requireUser();
    const admin = createAdminClient();

    for (const bucket of ["photos", "renders"]) {
      // Storage has no recursive delete: list this user's folder tree and remove every file.
      const files: string[] = [];
      const walk = async (prefix: string) => {
        const { data } = await admin.storage.from(bucket).list(prefix, { limit: 1000 });
        for (const f of data ?? []) {
          const path = `${prefix}/${f.name}`;
          if (f.id) files.push(path);
          else await walk(path);
        }
      };
      await walk(user.id);
      for (let i = 0; i < files.length; i += 100) await admin.storage.from(bucket).remove(files.slice(i, i + 100));
    }
    await admin
      .from("devices")
      .update({ user_id: null, claimed_at: null, claim_code: newClaimCode(), claim_expires_at: new Date(Date.now() + CLAIM_TTL_MS).toISOString() })
      .eq("user_id", user.id);
    const { error } = await admin.auth.admin.deleteUser(user.id); // cascades settings, photos, holdings, prefs, history, renders
    if (error) throw new Error("Couldn't delete your account. Try again.");
    await supabase.auth.signOut();
  });
  if (res.error) return res;
  redirect("/login");
}
