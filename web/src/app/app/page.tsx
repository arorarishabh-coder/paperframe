import { requirePageUser } from "@/lib/auth";
import { ensureSettings } from "@/lib/settings";
import { createAdminClient } from "@/lib/supabase/admin";
import { queueRender } from "@/lib/data/queue-render";
import { isUsable, loadSnapshot } from "@/lib/data/weather";
import { FrameCard, type Frame, type FrameCommand, type WifiRequest } from "./frame-card";
import { LATEST } from "@/lib/device/commands";
import { PagePreview, type Slide } from "./page-preview";
import { WeatherCard } from "./weather-card";
import styles from "./home.module.css";
import { PAGE_LABELS } from "@/lib/settings-options";

export const metadata = { title: "Home · Paperframe" };

// Short names for the preview; anything not listed falls back to the Settings label, then the page key.
const SHORT: Record<string, string> = { morning: "Morning", agenda: "Agenda", day: "My Day", photos: "Photo", news: "Briefing", reminders: "Reminders", routine: "Routine", history: "On this day", sky: "Night sky", poem: "Poem", word: "Word" };
const labelOf = (page: string) => SHORT[page] ?? (PAGE_LABELS as Record<string, string>)[page] ?? page;

export default async function Home() {
  const { supabase, user } = await requirePageUser();
  const name = (user?.user_metadata?.full_name as string | undefined)?.split(" ")[0];
  // RLS returns only this user's frames, and only the safe columns.
  const { data: frames } = await supabase
    .from("devices")
    .select("id, name, last_sync_at, current_page, agent_version, battery, net, time_ok, health")
    .order("claimed_at", { ascending: false })
    .limit(1);
  const frame = (frames?.[0] as Frame | undefined) ?? null;
  // Networks added for this frame (server-only table: never the password).
  const { data: wifiRows } = frame
    ? await createAdminClient().from("wifi_requests").select("id, ssid, status, error, created_at").eq("device_id", frame.id).eq("user_id", user.id).order("created_at", { ascending: false }).limit(10)
    : { data: [] };
  const wifi: WifiRequest[] = (wifiRows ?? []).map((w) => ({ id: w.id, ssid: w.ssid, status: w.status, error: w.error }));
  // Remote commands (server-only table): the last few, for the Manage panel.
  const { data: cmdRows } = frame
    ? await createAdminClient().from("device_commands").select("id, kind, status, result, created_at").eq("device_id", frame.id).eq("user_id", user.id).order("created_at", { ascending: false }).limit(6)
    : { data: [] };
  const commands: FrameCommand[] = (cmdRows ?? []).map((c) => ({ id: c.id, kind: c.kind, status: c.status, result: c.result, created_at: c.created_at }));
  const settings = await ensureSettings(user.id);
  const pages = settings.page_order.filter((p) => settings.pages_enabled.includes(p));

  // Weather card: this user's snapshot (read server-side; snapshots aren't client-readable).
  const snap = settings.lat != null && settings.lon != null ? await loadSnapshot(settings.lat, settings.lon, settings.units) : null;
  const weather = snap && isUsable(snap) ? { outlook: snap.text?.outlook ?? null, brief: snap.text?.brief ?? null, fetchedAt: snap.fetched_at } : null;

  // Preview: the user's own rendered pages, in frame order (QA-68). None yet → draw them now.
  const { data: rows } = await createAdminClient().from("rendered_pages").select("page, item_id, etag").eq("user_id", user.id);
  const { data: photoOrder } = await supabase.from("photos").select("id").order("position").order("created_at");
  const rank = new Map((photoOrder ?? []).map((p, i) => [p.id as string, i]));
  const slides: Slide[] = pages.flatMap((page) =>
    (rows ?? [])
      .filter((r) => r.page === page)
      .sort((a, b) => (page === "photos" ? (rank.get(a.item_id) ?? 1e9) - (rank.get(b.item_id) ?? 1e9) : a.item_id.localeCompare(b.item_id, "en", { numeric: true })))
      .map((r, i, list) => ({
        key: `${page}/${r.item_id}`,
        label: list.length > 1 ? `${labelOf(page)} ${i + 1}` : labelOf(page),
        src: `/api/frame/image/${page}/${encodeURIComponent(r.item_id)}?v=${r.etag.slice(0, 8)}`,
      })),
  );
  if (!slides.length) queueRender(user.id, { weather: true });

  return (
    <div className={styles.home}>
      <section>
        <h1 className={styles.title}>{name ? `Hello, ${name}` : "Your frame"}</h1>
        <p className={styles.sub}>Signed in as {user?.email}</p>
      </section>

      <section className={styles.device} aria-labelledby="device-h">
        <div className="label" id="device-h">
          Frame
        </div>
        <FrameCard frame={frame} wifi={wifi} commands={commands} latest={LATEST.version} timeZone={settings.timezone} pages={pages.filter((p) => (rows ?? []).some((r) => r.page === p))} />
      </section>

      <WeatherCard city={settings.city} weather={weather} />

      <section aria-labelledby="preview-h">
        <div className={styles.sectionHead}>
          <div className="label" id="preview-h">
            Preview
          </div>
          <span className={styles.note}>
            {slides.length ? "Exactly what your frame shows" : "Your pages are being drawn. Refresh in a minute; until then, sample pages"}
          </span>
        </div>
        <PagePreview slides={slides.length ? slides : undefined} pages={pages} />
      </section>
    </div>
  );
}
