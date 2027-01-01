import "server-only";
import { createHmac } from "node:crypto";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * "Sync now" (user decision 2026-12-31): the frame checks in once a day, but keeps one idle
 * Supabase Realtime connection open (not Vercel) on a per-frame secret topic. A broadcast on that
 * topic makes it sync at once. No content travels over it, only "sync"; the frame then fetches its
 * manifest over its own token as usual, so a stranger who guessed a topic could at most cause a sync.
 */
function serviceKey(): string {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY");
  return key;
}

/** Its own secret, so rotating the Supabase keys never changes the frames' topics. */
function topicSecret(): string {
  const secret = process.env.WAKE_SECRET;
  if (!secret) throw new Error("Missing WAKE_SECRET: set it in web/.env.local and Vercel");
  return secret;
}

/** The frame's secret topic: derived, so nothing is stored; only ever sent to that frame. */
export function wakeTopic(deviceId: string): string {
  return "wake:" + createHmac("sha256", topicSecret()).update(`paperframe-wake:${deviceId}`).digest("hex").slice(0, 40);
}

/** What the frame needs to listen: carried in its manifest's config.wake. */
export function wakeConfig(deviceId: string) {
  if (!process.env.WAKE_SECRET) return undefined; // no secret: no Sync now, daily sync still works
  return {
    url: SUPABASE_URL.replace(/^http/, "ws").replace(/\/$/, "") + "/realtime/v1/websocket",
    key: SUPABASE_ANON_KEY,
    topic: wakeTopic(deviceId),
  };
}

/** Tell these frames to sync now. Never throws: a failed wake just means the frame waits for its daily check-in. */
export async function wakeFrames(deviceIds: string[]): Promise<boolean> {
  return broadcast(deviceIds, "sync", {});
}

/**
 * Story time (0.2.6): a page turn travels over the same line as {seq, page, item_id}; the frame
 * already has every page, so it just draws it. No Vercel request is held open while reading.
 */
export async function sendStoryTurn(frameIds: string[], turn: { seq: number; page: number; item_id: string }): Promise<boolean> {
  return broadcast(frameIds, "story", turn);
}

export async function userFrameIds(userId: string): Promise<string[]> {
  const { data, error } = await createAdminClient().from("devices").select("id").eq("user_id", userId);
  if (error) console.error("wake: couldn't list frames:", error.message);
  return (data ?? []).map((d) => d.id as string);
}

async function broadcast(deviceIds: string[], event: "sync" | "story", payload: Record<string, unknown>): Promise<boolean> {
  if (!deviceIds.length || !process.env.WAKE_SECRET) return false;
  try {
    const key = serviceKey();
    const res = await fetch(`${SUPABASE_URL.replace(/\/$/, "")}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messages: deviceIds.map((id) => ({ topic: wakeTopic(id), event, payload, private: false })) }),
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) console.error("wake broadcast failed:", res.status, await res.text().catch(() => ""));
    return res.ok;
  } catch (e) {
    console.error("wake broadcast failed:", e);
    return false;
  }
}

/** Wake every frame on this account (after a new note, a story starting, a routine opening). */
export async function wakeUserFrames(userId: string): Promise<boolean> {
  return wakeFrames(await userFrameIds(userId));
}
