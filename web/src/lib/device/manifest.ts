import "server-only";
import { createHash } from "node:crypto";
import { overlaysFor } from "@/render";
import type { PageType } from "@/render/types";
import type { Settings } from "@/lib/settings";
import { ensureRendered } from "./render-store";

const PAGE_TYPES: PageType[] = ["home", "weather", "photos", "portfolio", "news"];
const hhmm = (t: string | null) => (t ? t.slice(0, 5) : null);

/** Build the claimed-device sync body (docs/CONTRACTS.md) from the owner's settings. */
export async function buildManifest(settings: Settings, pushId: string | null = null) {
  const pages = settings.page_order.filter(
    (p): p is PageType => PAGE_TYPES.includes(p as PageType) && settings.pages_enabled.includes(p),
  );
  const rendered = await ensureRendered(settings, pages);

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
      pinned: settings.pinned_photo_id ? { page: "photos", item_id: settings.pinned_photo_id } : null,
    },
    pages: pages.filter((type) => rendered.some((r) => r.page === type)).map((type) => ({
      type,
      item_interval_sec: type === "photos" ? settings.photo_interval_sec : 0,
      items: rendered
        .filter((r) => r.page === type)
        .map((r) => ({
          id: r.item_id,
          image_url: `/api/device/image/${type}/${encodeURIComponent(r.item_id)}`,
          etag: r.etag,
          overlays: overlaysFor(type),
        })),
    })),
  };
  return { body, etag: etagOf(body) };
}

export function etagOf(body: unknown): string {
  return `"${createHash("sha1").update(JSON.stringify(body)).digest("hex")}"`;
}
