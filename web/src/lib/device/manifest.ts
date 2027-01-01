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
import { getStory, isLive, storyItemId, STORY_IDLE_MIN } from "@/lib/story";
import { activeRoutine, listRoutines } from "@/lib/routines";

const PAGE_TYPES: PageType[] = ["morning", "agenda", "day", "meds", "home", "world", "weather", "photos", "portfolio", "sports", "events", "news", "word", "idiom", "history", "poem", "sky", "notes", "commute", "reminders"];
const hhmm = (t: string | null) => (t ? t.slice(0, 5) : null);
const STALE_MS = 10 * 60 * 1000;

/**
 * Build the claimed-device sync body (docs/CONTRACTS.md) from the owner's settings and the
 * bitmaps already rendered. Syncs never render (QA-63), except a brand-new frame's first sync;
 * if the renders are stale (no scheduler running) a refresh is queued after the response.
 */
/**
 * Seconds until the frame's next check-in: once a day at 11:20 UTC, 20 minutes after the daily
 * data tick (migration 0051). User decision 2026-11-15: the frame talks to the backend once a day.
 * Frames from 0.2.4 count "offline" only from a failed sync, so a day-long wait shows no badge.
 */
export function dailyPollSec(now = Date.now()): number {
  const d = new Date(now);
  let next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 11, 20);
  if (next - now < 60_000) next += 86_400_000;
  return Math.round((next - now) / 1000);
}

export async function buildManifest(settings: Settings, pushId: string | null = null, pushPage: string | null = null) {
  const rotation = settings.page_order.filter(
    (p): p is PageType => PAGE_TYPES.includes(p as PageType) && settings.pages_enabled.includes(p),
  );
  const pages: PageType[] = ["routine", ...rotation]; // "routine" only matters for the first-sync render below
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

  // Kids' routine: while a routine's window is open the frame shows only its chart (pinned, no
  // rotation), like a story; quiet hours don't hide it. Outside the window, normal pages.
  const liveRoutine = activeRoutine(await listRoutines(settings.user_id), settings.timezone);
  const chart = liveRoutine ? rendered.find((r) => r.page === "routine" && r.item_id === liveRoutine.id) : undefined;
  if (chart && !(await getStory(settings.user_id).then((s) => s && isLive(s)))) {
    const body = {
      claimed: true,
      config: {
        timezone: settings.timezone,
        auto_advance: false,
        page_dwell_sec: settings.page_dwell_sec,
        manual_hold_sec: 3600,
        quiet_hours: null,
        full_refresh_every: 10, // ticks redraw gently; an occasional full refresh clears ghosting
        poll_sec: dailyPollSec(),
        push_id: pushId,
        push_page: pushId && pushPage === "routine" ? "routine" : null,
        pinned: { page: "routine", item_id: chart.item_id },
      },
      pages: [{ type: "routine", item_interval_sec: 0, rotate_on_visit: false, items: [{ id: chart.item_id, image_url: `/api/device/image/routine/${encodeURIComponent(chart.item_id)}`, etag: chart.etag, overlays: [] }] }],
    };
    return { body, etag: etagOf(body) };
  }

  // Story time: while a book is open, the frame shows only the book, holds the page the phone set,
  // and keeps a waiting request open for the next turn (lib/story.ts). Quiet hours don't apply
  // (bedtime stories) and pages never advance on their own.
  const session = await getStory(settings.user_id);
  const bookPages = rendered.filter((r) => r.page === "story" && session && r.item_id.startsWith(`${session.story_id}-`)).sort((a, b) => a.item_id.localeCompare(b.item_id));
  if (session && isLive(session) && bookPages.length) {
    const current = storyItemId(session.story_id, session.page);
    // The frame has the book now: "On the frame" in the app (0.2.6 frames don't hold a waiting request).
    if (!session.frame_seen_at || new Date(session.frame_seen_at).getTime() < new Date(session.started_at).getTime()) {
      await db.from("story_sessions").update({ frame_seen_at: new Date().toISOString() }).eq("user_id", settings.user_id);
    }
    const book = {
      claimed: true,
      config: {
        timezone: settings.timezone,
        auto_advance: false,
        page_dwell_sec: settings.page_dwell_sec,
        manual_hold_sec: 3600,
        quiet_hours: null,
        full_refresh_every: 6, // a clean full refresh every few turns keeps the picture crisp
        poll_sec: dailyPollSec(),
        push_id: pushId,
        push_page: pushId && pushPage === "story" ? "story" : null,
        pinned: { page: "story", item_id: current },
        // idle_sec: a frame on the quiet line (0.2.6) closes an untouched book itself by syncing.
        story: { seq: session.seq, page: session.page, item_id: current, wait_url: "/api/device/story/wait", idle_sec: STORY_IDLE_MIN * 60 },
      },
      pages: [
        {
          type: "story",
          item_interval_sec: 0,
          rotate_on_visit: false,
          items: bookPages.map((r) => ({ id: r.item_id, image_url: `/api/device/image/story/${encodeURIComponent(r.item_id)}`, etag: r.etag, overlays: [] })),
        },
      ],
    };
    return { body: book, etag: etagOf(book) };
  }

  // Photos in the user's order; news screens by number.
  const { data: photoOrder } = await db.from("photos").select("id").eq("user_id", settings.user_id).order("position").order("created_at");
  const rank = new Map((photoOrder ?? []).map((p, i) => [p.id as string, i]));
  const sortItems = (type: PageType, list: typeof rendered) =>
    [...list].sort((a, b) =>
      type === "photos"
        ? (rank.get(a.item_id) ?? 1e9) - (rank.get(b.item_id) ?? 1e9)
        : NUMBERED.includes(type)
          ? Number(a.item_id.split("-").pop() ?? 0) - Number(b.item_id.split("-").pop() ?? 0)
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
      // Once a day (user decision 2026-11-15), just after the 11:00 UTC data tick.
      poll_sec: dailyPollSec(),
      push_id: pushId,
      push_page: pushId && pushPage && rendered.some((r) => r.page === pushPage) && pages.includes(pushPage as PageType) ? pushPage : null, // "Show on frame"
      pinned: settings.pinned_photo_id ? { page: "photos", item_id: settings.pinned_photo_id } : null,
    },
    pages: withWordBetween(settings, pages
      .filter((type) => rendered.some((r) => r.page === type && (type !== "routine" || r.item_id.startsWith("results-"))))
      .map((type) => ({
        type,
        // Portfolio over several pages (positions, 12 each): the page stays up one dwell per page and
        // turns to the next page each dwell, so every position is seen on each visit.
        // Medicines over several pages works the same way.
        ...((type === "portfolio" || type === "meds") && settings.auto_advance && rendered.filter((r) => r.page === type).length > 1
          ? { dwell_sec: settings.page_dwell_sec * rendered.filter((r) => r.page === type).length }
          : {}),
        item_interval_sec: type === "photos" ? settings.photo_interval_sec : (type === "portfolio" || type === "meds") && settings.auto_advance ? settings.page_dwell_sec : 0, // parked (auto-advance off): stays put
        // The Briefing shows the next three stories each time it comes round (user request 2026-10-04).
        // Learning cards (2026-11-16): the next word / idiom / event each time the page comes round.
        rotate_on_visit: type === "news" || type === "word" || type === "idiom" || type === "history",
        // (story pages never appear here: they only come with an open book, above)
        items: sortItems(
          type,
          rendered.filter((r) => r.page === type && (type !== "routine" || r.item_id.startsWith("results-"))),
        ).map((r) => ({
          id: r.item_id,
          image_url: `/api/device/image/${type}/${encodeURIComponent(r.item_id)}`,
          etag: r.etag,
          overlays: type === "world" ? worldOverlays(cleanWorldClocks(settings.world_clocks).map((w) => w.tz)) : overlaysFor(type),
        })),
      }))),
  };
  return { body, etag: etagOf(body) };
}

/** Cards numbered "word-1", "word-2", …: shown in number order (the database returns them in any order). */
const NUMBERED: PageType[] = ["news", "word", "idiom", "history"];

/**
 * "A word between every page" (user ask 2026-11-16): the Word page also comes up after every other
 * page. The frame keeps one place per page type and moves to the next word on each visit, so with
 * 30 s pages a new word shows every minute, and every other page comes round half as often.
 */
export function withWordBetween<P extends { type: string }>(settings: { word_between?: boolean }, list: P[]): P[] {
  const word = list.find((p) => p.type === "word");
  if (!settings.word_between || !word || list.length < 3) return list;
  return list.filter((p) => p !== word).flatMap((p) => [p, word]);
}

export function etagOf(body: unknown): string {
  return `"${createHash("sha1").update(JSON.stringify(body)).digest("hex")}"`;
}
