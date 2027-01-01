import "server-only";
import { createHash } from "node:crypto";
import { after } from "next/server";
import { renderPage } from "@/render";
import { storyById } from "@/render/story";
import { STORY_ART_VERSION } from "@/render/story/parts";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendStoryTurn, userFrameIds, wakeUserFrames } from "@/lib/device/wake";

/**
 * Story time (2026-10-06): a picture book on the frame, pages turned from the phone. Starting a
 * story renders every page once (items "story/<id>-NN"), so the frame has the whole book before the
 * first tap; a turn is then just a number. The frame learns about it through a waiting request
 * (`waitForTurn`) and flips with a fast partial refresh: about a second, like a Kindle.
 */
const BUCKET = "renders";
export const STORY_IDLE_MIN = 30; // an untouched story closes itself; the frame goes back to its pages
const itemId = (storyId: string, page: number) => `${storyId}-${String(page).padStart(2, "0")}`;

export type StorySession = { user_id: string; story_id: string; page: number; seq: number; started_at: string; updated_at: string; frame_seen_at: string | null };

export const isLive = (s: { updated_at: string } | null | undefined, now = Date.now()) => !!s && now - new Date(s.updated_at).getTime() < STORY_IDLE_MIN * 60_000;

export async function getStory(userId: string): Promise<StorySession | null> {
  const { data } = await createAdminClient().from("story_sessions").select("user_id, story_id, page, seq, started_at, updated_at, frame_seen_at").eq("user_id", userId).maybeSingle();
  return (data as StorySession | null) ?? null;
}

/**
 * Render every page of the story for this user (skipping pages already drawn for it), one at a time.
 * Other books' pages are kept (the manifest only lists the open book).
 */
async function renderStory(userId: string, storyId: string): Promise<void> {
  const story = storyById(storyId);
  if (!story) throw new Error("unknown story");
  const db = createAdminClient();
  const { data: have } = await db.from("rendered_pages").select("item_id, input_hash").eq("user_id", userId).eq("page", "story");
  const hashOf = (page: number) => createHash("sha1").update(`story:${STORY_ART_VERSION}:${storyId}:${page}:${JSON.stringify(story.pages[page].text)}`).digest("hex");
  for (let page = 0; page < story.pages.length; page++) {
    const id = itemId(storyId, page);
    const hash = hashOf(page);
    if ((have ?? []).some((h) => h.item_id === id && h.input_hash === hash)) continue;
    const { png, etag } = await renderPage({ type: "story", data: { storyId, page } });
    const image_path = `${userId}/story/${id}.png`;
    const up = await db.storage.from(BUCKET).upload(image_path, png, { contentType: "image/png", upsert: true });
    if (up.error) throw new Error(`upload ${image_path}: ${up.error.message}`);
    const { error } = await db
      .from("rendered_pages")
      .upsert({ user_id: userId, page: "story", item_id: id, image_path, etag, input_hash: hash, dirty: false, rendered_at: new Date().toISOString() }, { onConflict: "user_id,page,item_id" });
    if (error) throw new Error(`rendered_pages story/${id}: ${error.message}`);
  }
}

/** Ask the frame to check in now (it picks up the book and opens it, or goes back to its pages). */
async function nudgeFrame(userId: string, page: "story" | null) {
  await createAdminClient().from("devices").update({ push_requested_at: new Date().toISOString(), push_page: page }).eq("user_id", userId);
  await wakeUserFrames(userId);
}

export async function startStory(userId: string, storyId: string): Promise<StorySession> {
  if (!storyById(storyId)) throw new Error("unknown story");
  await renderStory(userId, storyId); // every book's pages are kept: switching back is instant
  const db = createAdminClient();
  const prev = await getStory(userId);
  const row = { user_id: userId, story_id: storyId, page: 0, seq: (prev?.seq ?? 0) + 1, started_at: new Date().toISOString(), updated_at: new Date().toISOString() };
  const { error } = await db.from("story_sessions").upsert(row, { onConflict: "user_id" });
  if (error) throw new Error(`story session: ${error.message}`);
  await noteRead(userId, storyId, 0, true).catch((e) => console.error("story record failed:", e));
  await nudgeFrame(userId, "story");
  return { ...row, frame_seen_at: prev?.frame_seen_at ?? null };
}

/** Go to a page (clamped). Only the number changes; the frame already has every page. */
export async function turnStory(userId: string, page: number): Promise<StorySession | null> {
  const frames = userFrameIds(userId); // in parallel with the update: a tap never waits for both in turn
  for (let attempt = 0; attempt < 4; attempt++) {
    const s = await getStory(userId);
    if (!s || !isLive(s)) return null;
    const last = (storyById(s.story_id)?.pages.length ?? 1) - 1;
    const next = Math.max(0, Math.min(last, Math.round(page)));
    // Only if nobody turned in between: two quick taps never share a seq (the frame drops repeats).
    const { data, error } = await createAdminClient()
      .from("story_sessions")
      .update({ page: next, seq: s.seq + 1, updated_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("seq", s.seq)
      .select("user_id, story_id, page, seq, started_at, updated_at, frame_seen_at")
      .maybeSingle();
    if (error) throw new Error(`story turn: ${error.message}`);
    if (!data) continue; // another tap won: read again and go on from its seq
    // 0.2.6 frames get the turn over their quiet line at once; older ones follow with the waiting request.
    await sendStoryTurn(await frames, { seq: data.seq as number, page: next, item_id: itemId(s.story_id, next) });
    // The reading record is written after the answer: a page turn never waits for it.
    after(() => noteRead(userId, s.story_id, next, false).catch((e) => console.error("story record failed:", e)));
    return data as StorySession;
  }
  throw new Error("story turn: too many taps at once");
}

/** Close the book on the frame. The book's pages and the library record stay (user: "do not delete it"). */
export async function endStory(userId: string) {
  await createAdminClient().from("story_sessions").delete().eq("user_id", userId);
  await nudgeFrame(userId, null);
}

export type LibraryEntry = { story_id: string; first_read_at: string; last_read_at: string; times_read: number; last_page: number };

/** The account's reading record, one row per story read. */
export async function getLibrary(userId: string): Promise<LibraryEntry[]> {
  const { data } = await createAdminClient().from("story_library").select("story_id, first_read_at, last_read_at, times_read, last_page").eq("user_id", userId);
  return (data as LibraryEntry[] | null) ?? [];
}

/** Record a read: a new opening counts once; turning pages updates where the reader is. */
export async function noteRead(userId: string, storyId: string, page: number, opened: boolean) {
  const db = createAdminClient();
  const now = new Date().toISOString();
  const { data: row } = await db.from("story_library").select("times_read").eq("user_id", userId).eq("story_id", storyId).maybeSingle();
  if (!row) {
    const { error } = await db.from("story_library").insert({ user_id: userId, story_id: storyId, first_read_at: now, last_read_at: now, times_read: 1, last_page: page });
    if (!error) return;
    if (error.code !== "23505") throw new Error(`story library: ${error.message}`);
    return noteRead(userId, storyId, page, opened); // a second start won the insert: count this one as an update
  }
  await db
    .from("story_library")
    .update({ last_read_at: now, last_page: page, ...(opened ? { times_read: (row.times_read as number) + 1 } : {}) })
    .eq("user_id", userId)
    .eq("story_id", storyId);
}

/**
 * The frame's waiting request: answers as soon as the page changes (seq differs from what the
 * frame has) or the story ends, else after ~25 s with nothing new. Polls the row every 300 ms.
 */
export async function waitForTurn(userId: string, seenSeq: number, maxMs = 25_000) {
  const db = createAdminClient();
  const end = Date.now() + maxMs;
  await db.from("story_sessions").update({ frame_seen_at: new Date().toISOString() }).eq("user_id", userId);
  for (;;) {
    const s = await getStory(userId);
    if (!s || !isLive(s)) return { active: false as const };
    if (s.seq !== seenSeq || Date.now() >= end) return { active: true as const, seq: s.seq, page: s.page, item_id: itemId(s.story_id, s.page) };
    await new Promise((r) => setTimeout(r, 300));
  }
}

export const storyItemId = itemId;
