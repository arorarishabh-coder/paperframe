import "server-only";
import { createHash } from "node:crypto";
import { after } from "next/server";
import { overlaysFor } from "@/render";
import { worldOverlays } from "@/render/world-layout";
import { cleanWorldClocks } from "@/lib/world-clocks";
import type { PageType } from "@/render/types";
import type { Settings } from "@/lib/settings";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureRendered, type RenderedItem } from "./render-store";

const PAGE_TYPES: PageType[] = ["morning", "agenda", "day", "home", "world", "weather", "photos", "portfolio", "news", "notes", "commute", "reminders"];
const hhmm = (t: string | null) => (t ? t.slice(0, 5) : null);
const STALE_MS = 10 * 60 * 1000;

/**
 * Build the claimed-device sync body (docs/CONTRACTS.md) from the owner's settings and the
 * bitmaps already rendered. Syncs never render (QA-63), except a brand-new frame's first sync;
 * if the renders are stale (no scheduler running) a refresh is queued after the response.
 */
export async function buildManifest(settings: Settings, pushId: string | null = null, pushPage: string | null = null) {
  const pages = settings.page_order.filter(
    (p): p is PageType => PAGE_TYPES.includes(p as PageType) && settings.pages_enabled.includes(p),
  );
  const db = createAdminClient();
  const { data: rows } = await db.from("rendered_pages").select("page, item_id, etag, image_path, rendered_at").eq("user_id", settings.user_id);

  let rendered: (RenderedItem & { rendered_at?: string })[] = rows ?? [];
  if (!rendered.length) {
    rendered = await ensureRendered(settings, pages); // first sync: nothing to show yet
  } else {
    const newest = Math.max(...rendered.map((r) => new Date(r.rendered_at ?? 0).getTime()));
    if (Date.now() - newest > STALE_MS) {
      after(() => ensureRendered(settings, pages).then(() => undefined).catch((e) => console.error("background render failed:", e)));
    }
  }

  // Photos in the user's order; news screens by number.
  const { data: photoOrder } = await db.from("photos").select("id").eq("user_id", settings.user_id).order("position").order("created_at");
  const rank = new Map((photoOrder ?? []).map((p, i) => [p.id as string, i]));
  const sortItems = (type: PageType, list: typeof rendered) =>
    [...list].sort((a, b) =>
      type === "photos"
        ? (rank.get(a.item_id) ?? 1e9) - (rank.get(b.item_id) ?? 1e9)
        : type === "news"
          ? Number(a.item_id.split("-")[1] ?? 0) - Number(b.item_id.split("-")[1] ?? 0)
          : 0,
    );

  const quiet = settings.quiet_start && settings.quiet_end ? { start: hhmm(settings.quiet_start), end: hhmm(settings.quiet_end) } : null;
  const body = {
    claimed: true,
    config: {
      timezone: settings.timezone,
      auto_advance: settings.auto_advance,
      page_dwell_sec: settings.page_dwell_sec,
      manual_hold_sec: 300,
      quiet_hours: quiet,
      full_refresh_every: 8,
      poll_sec: 60, // unchanged check-ins are a tiny 304; keeps "Push now" and edits under a minute
      push_id: pushId,
      push_page: pushId && pushPage && rendered.some((r) => r.page === pushPage) && pages.includes(pushPage as PageType) ? pushPage : null, // "Show on frame"
      pinned: settings.pinned_photo_id ? { page: "photos", item_id: settings.pinned_photo_id } : null,
    },
    pages: pages
      .filter((type) => rendered.some((r) => r.page === type))
      .map((type) => ({
        type,
        item_interval_sec: type === "photos" ? settings.photo_interval_sec : 0,
        // The Briefing shows the next three stories each time it comes round (user request 2026-10-04).
        rotate_on_visit: type === "news",
        items: sortItems(
          type,
          rendered.filter((r) => r.page === type),
        ).map((r) => ({
          id: r.item_id,
          image_url: `/api/device/image/${type}/${encodeURIComponent(r.item_id)}`,
          etag: r.etag,
          overlays: type === "world" ? worldOverlays(cleanWorldClocks(settings.world_clocks).map((w) => w.tz)) : overlaysFor(type),
        })),
      })),
  };
  return { body, etag: etagOf(body) };
}

export function etagOf(body: unknown): string {
  return `"${createHash("sha1").update(JSON.stringify(body)).digest("hex")}"`;
}
