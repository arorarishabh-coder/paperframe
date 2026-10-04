import { requirePageUser } from "@/lib/auth";
import { ensureSettings } from "@/lib/settings";
import { NEWS_SOURCES } from "@/lib/news-sources";
import { createAdminClient } from "@/lib/supabase/admin";
import { SettingsForm } from "./settings-form";
import { AccountCard, PeopleCard } from "./cards";
import { PlacesCard, type PlaceStatus } from "./places-card";
import { IphoneCard, type IphoneStatus } from "./iphone-card";
import { routesConfigured } from "@/lib/data/commute";
import { MAX_FEEDS } from "@/lib/data/calendar";
import { CalendarCard, type CalendarStatus } from "./calendar-card";
import ui from "../ui.module.css";

export const metadata = { title: "Settings · Paperframe" };

export default async function SettingsPage() {
  const { supabase, user, isAdmin } = await requirePageUser();
  await ensureSettings(user.id);
  const [{ data: s }, { data: prefs }] = await Promise.all([
    supabase.from("settings").select("*").eq("user_id", user.id).single(),
    supabase.from("news_prefs").select("source, enabled"),
  ]);
  if (!s) throw new Error("Couldn't load your settings.");
  const disabled = new Set((prefs ?? []).filter((p) => !p.enabled).map((p) => p.source));
  const invites = isAdmin ? ((await createAdminClient().from("allowed_emails").select("email, note").order("added_at")).data ?? []) : [];

  const { data: placeRows } = await supabase.from("places").select("id, kind, label, address").order("position");
  const { data: times } = await supabase.from("commute_times").select("place_id, minutes, via, error, fetched_at");
  const timeOf = new Map((times ?? []).map((t) => [t.place_id, t]));
  const homeRow = (placeRows ?? []).find((p) => p.kind === "home");
  const home = { label: homeRow?.label ?? "Home", address: homeRow?.address ?? "" };
  const placeStatus: PlaceStatus[] = (placeRows ?? [])
    .filter((p) => p.kind === "place")
    .map((p) => {
      const t = timeOf.get(p.id);
      return {
        label: p.label,
        address: p.address,
        minutes: t?.minutes ?? null,
        via: t?.via ?? null,
        error: t?.error ?? null,
        when: t?.fetched_at ? new Intl.DateTimeFormat("en-US", { timeZone: s.timezone, hour: "numeric", minute: "2-digit" }).format(new Date(t.fetched_at)) : null,
      };
    });

  // iPhone shortcut status (apple_links is server-only; sleep/reminders are owner-readable).
  const fmt = (iso: string) => new Intl.DateTimeFormat("en-US", { timeZone: s.timezone, weekday: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
  const { data: link } = await createAdminClient().from("apple_links").select("last_sync_at").eq("user_id", user.id).maybeSingle();
  const { data: lastNight } = await supabase.from("sleep_nights").select("night, asleep_min").order("night", { ascending: false }).limit(1).maybeSingle();
  const { data: rl } = await supabase.from("reminder_lists").select("list_name, items").maybeSingle();
  const iphone: IphoneStatus = {
    connected: !!link,
    lastSync: link?.last_sync_at ? fmt(link.last_sync_at) : null,
    sleep: lastNight ? `${Math.floor(lastNight.asleep_min / 60)} h ${lastNight.asleep_min % 60} m (${lastNight.night})` : null,
    list: rl ? `${(rl.items as unknown[]).length} open in ${rl.list_name}` : null,
  };

  // Calendars: feeds are server-only (the links are secrets); only label, source and status reach the page.
  const { data: feedRows } = await createAdminClient().from("calendar_feeds").select("id, label, url, last_ok_at, last_error").eq("user_id", user.id).order("created_at");
  const { data: evRows } = await supabase.from("calendar_events").select("feed_id");
  const counts = new Map<string, number>();
  for (const e of evRows ?? []) counts.set(e.feed_id, (counts.get(e.feed_id) ?? 0) + 1);
  const sourceOf = (u: string) => (new URL(u).hostname.endsWith("google.com") ? "Google" : new URL(u).hostname.endsWith("icloud.com") ? "iCloud" : "Outlook");
  const calendars: CalendarStatus[] = (feedRows ?? []).map((f) => ({ id: f.id, label: f.label, source: sourceOf(f.url), events: counts.get(f.id) ?? 0, synced: f.last_ok_at ? fmt(f.last_ok_at) : null, error: f.last_error }));

  return (
    <div className={ui.page}>
      <section>
        <h1 className={ui.title}>Settings</h1>
        <p className={ui.lede}>How your frame looks and behaves. Changes reach the frame at its next check-in, within 5 minutes.</p>
      </section>
      <SettingsForm
        initial={{
          city: s.city,
          lat: s.lat,
          lon: s.lon,
          units: s.units,
          timezone: s.timezone,
          page_order: s.page_order,
          pages_enabled: s.pages_enabled,
          auto_advance: s.auto_advance,
          page_dwell_sec: s.page_dwell_sec,
          photo_interval_min: Math.round(s.photo_interval_sec / 60),
          quiet_enabled: !!(s.quiet_start && s.quiet_end),
          quiet_start: (s.quiet_start ?? "23:00").slice(0, 5),
          quiet_end: (s.quiet_end ?? "07:00").slice(0, 5),
          quote_style: s.quote_style,
          ai_tone: s.ai_tone,
          news_sources: NEWS_SOURCES.map((n) => n.id).filter((id) => !disabled.has(id)),
        }}
        timezones={Intl.supportedValuesOf("timeZone")}
      />
      <CalendarCard feeds={calendars} max={MAX_FEEDS} />
      <PlacesCard home={home} places={placeStatus} connected={routesConfigured()} />
      <IphoneCard status={iphone} />
      {isAdmin ? <PeopleCard ownerEmail={user.email ?? ""} invites={invites} /> : null}
      <AccountCard email={user.email ?? ""} />
    </div>
  );
}
