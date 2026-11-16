import { requirePageUser } from "@/lib/auth";
import { ensureSettings } from "@/lib/settings";
import { NEWS_SOURCES } from "@/lib/news-sources";
import { createAdminClient } from "@/lib/supabase/admin";
import { SettingsForm } from "./settings-form";
import { AccountCard, PeopleCard } from "./cards";
import { PlacesCard, type PlaceStatus } from "./places-card";
import { IphoneCard, type IphoneStatus } from "./iphone-card";
import { routesConfigured } from "@/lib/data/commute";
import { accessFor, getLink } from "@/lib/data/calendar";
import { configured, PROVIDERS, PROVIDER_NAMES, ReconnectError } from "@/lib/data/oauth";
import { listCalendars } from "@/lib/data/remote-calendars";
import { ConnectedCard, type AccountStatus } from "./connected-card";
import { WorldClockCard } from "./world-card";
import { BinsCard } from "./bins-card";
import { SportsCard } from "./sports-card";
import { EventsCard } from "./events-card";
import { isEventType } from "@/lib/data/events-feed";
import { cleanTeams } from "@/lib/data/sports-feed";
import { cleanWorldClocks } from "@/lib/world-clocks";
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

  // Connected accounts (tokens are server-only). Both providers load in parallel, and a slow or
  // failing provider gives up after 8 s with a message instead of holding the page.
  const admin = createAdminClient();
  const deadline = <T,>(ms: number, work: Promise<T>) => Promise.race([work, new Promise<never>((_, no) => setTimeout(() => no(new Error("timeout")), ms))]);
  const accounts: AccountStatus[] = await Promise.all(
    PROVIDERS.map(async (p): Promise<AccountStatus> => {
      const [link, { data: meta }, { data: feeds }] = await Promise.all([
        getLink(user.id, p),
        admin.from("oauth_links").select("last_ok_at, last_error").eq("user_id", user.id).eq("provider", p).maybeSingle(),
        admin.from("calendar_feeds").select("remote_id, label, last_error").eq("user_id", user.id).eq("kind", p),
      ]);
      const on = new Map((feeds ?? []).map((f) => [f.remote_id as string, f]));
      let calendars: AccountStatus["calendars"] = (feeds ?? []).map((f) => ({ id: f.remote_id as string, name: f.label as string, primary: false, on: true, error: (f.last_error as string | null) ?? null }));
      let error = meta?.last_error ?? null;
      if (link) {
        try {
          const live = await deadline(8000, (async () => listCalendars(p, await accessFor(link)))());
          calendars = live.map((c) => ({ id: c.id, name: c.name, primary: c.primary, on: on.has(c.id), error: (on.get(c.id)?.last_error as string | null) ?? null }));
          // Switched on here but gone at the provider: still listed, so it can be switched off.
          for (const f of feeds ?? []) if (!live.some((c) => c.id === f.remote_id)) calendars.push({ id: f.remote_id as string, name: f.label as string, primary: false, on: true, error: "No longer in this account" });
        } catch (e) {
          error = e instanceof ReconnectError ? e.message : "Couldn't load your calendars just now. The ones already on keep updating.";
        }
      }
      return { provider: p, name: PROVIDER_NAMES[p], configured: configured(p), email: link?.account_email ?? null, mail: !!link?.mail_enabled, synced: meta?.last_ok_at ? fmt(meta.last_ok_at) : null, error, calendars };
    }),
  );
  const mailOn = accounts.some((a) => a.provider === "microsoft" && a.mail);
  const { data: mt } = mailOn ? await supabase.from("mail_tasks").select("tasks, updated_at, mail_count").maybeSingle() : { data: null };
  const mailStatus = mt ? `${(mt.tasks as unknown[]).length} tasks from ${mt.mail_count} emails · ${fmt(mt.updated_at)}` : null;

  return (
    <div className={ui.page}>
      <section>
        <h1 className={ui.title}>Settings</h1>
        <p className={ui.lede}>How your frame looks and behaves. Changes reach the frame at its once-a-day check-in, early each morning.</p>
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
          word_between: s.word_between ?? false,
          page_dwell_sec: s.page_dwell_sec,
          photo_interval_min: Math.round(s.photo_interval_sec / 60),
          quiet_enabled: !!(s.quiet_start && s.quiet_end),
          quiet_start: (s.quiet_start ?? "23:00").slice(0, 5),
          quiet_end: (s.quiet_end ?? "07:00").slice(0, 5),
          quote_style: s.quote_style,
          weather_art: s.weather_art ?? "cat",
          ai_tone: s.ai_tone,
          news_sources: NEWS_SOURCES.map((n) => n.id).filter((id) => !disabled.has(id)),
        }}
        timezones={Intl.supportedValuesOf("timeZone")}
      />
      <ConnectedCard accounts={accounts} mailStatus={mailStatus} />
      <WorldClockCard initial={cleanWorldClocks(s.world_clocks)} />
      <SportsCard initial={cleanTeams(s.sports_teams)} />
      <EventsCard
        weatherCity={s.city ?? null}
        initial={{
          place: s.events_place && typeof (s.events_place as { lat?: unknown }).lat === "number" ? (s.events_place as { label: string; lat: number; lon: number }) : null,
          radius: s.events_radius ?? 25,
          when: (["weekend", "week", "fortnight"] as const).find((w) => w === s.events_when) ?? "week",
          types: (s.events_types ?? []).filter(isEventType),
          keywords: s.events_keywords ?? [],
          family: s.events_family !== false,
        }}
      />
      <BinsCard initial={{ trash_day: s.trash_day ?? null, recycling_day: s.recycling_day ?? null, recycling_every: s.recycling_every === 2 ? 2 : 1, recycling_anchor: s.recycling_anchor ?? null }} />
      <PlacesCard home={home} places={placeStatus} connected={routesConfigured()} />
      <IphoneCard status={iphone} />
      {isAdmin ? <PeopleCard ownerEmail={user.email ?? ""} invites={invites} /> : null}
      <AccountCard email={user.email ?? ""} />
    </div>
  );
}
