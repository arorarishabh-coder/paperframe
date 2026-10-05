import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import { after } from "next/server";
import { isAllowed } from "@/lib/access";
import { hashToken } from "@/lib/device/tokens";
import { renderUser } from "@/lib/data/jobs";
import { createAdminClient } from "@/lib/supabase/admin";
import { deleteDoodles, doodlePath, storeDoodle } from "@/lib/doodle";

export { DOODLE_H, DOODLE_W, AUTHOR_MAX, FAMILY_LIFETIMES, NOTE_LIFETIMES, NOTE_MAX, cleanNoteText, expiryFor, noteUntil, noteWhen, type NoteLifetime } from "./notes-text";

/** A fresh family link token; only its hash is stored, so the link is shown once per reset. */
export async function newFamilyLink(userId: string): Promise<string> {
  const token = randomBytes(18).toString("base64url");
  const { error } = await createAdminClient()
    .from("note_links")
    .upsert({ user_id: userId, token_hash: hashToken(token), created_at: new Date().toISOString() }, { onConflict: "user_id" });
  if (error) throw new Error(`note link: ${error.message}`);
  return token;
}

/** The frame owner behind a family link, or null if the link is unknown/replaced/off or the owner lost access. */
export async function activeLinkOwner(token: unknown): Promise<string | null> {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{20,40}$/.test(token)) return null;
  const db = createAdminClient();
  const { data } = await db.from("note_links").select("user_id").eq("token_hash", hashToken(token)).maybeSingle();
  const owner = (data?.user_id as string | undefined) ?? null;
  if (!owner) return null;
  const { data: u } = await db.auth.admin.getUserById(owner);
  return (await isAllowed(u.user?.email)) ? owner : null; // a link dies with its owner's access
}

export async function removeFamilyLink(userId: string) {
  const { error } = await createAdminClient().from("note_links").delete().eq("user_id", userId);
  if (error) throw new Error(`note link: ${error.message}`);
}

/**
 * After a new note: redraw the Notes page, then ask the frame to show it (Show on frame).
 * In that order, so the frame never gets a jump to a page it doesn't have yet.
 */
export function showNewNote(userId: string) {
  after(async () => {
    try {
      await renderUser(userId);
      // Don't clobber a Show-on-frame tap from the last minute that the frame may not have seen yet.
      const recent = new Date(Date.now() - 60_000).toISOString();
      await createAdminClient()
        .from("devices")
        .update({ push_requested_at: new Date().toISOString(), push_page: "notes" })
        .eq("user_id", userId)
        .or(`push_requested_at.is.null,push_requested_at.lt.${recent},push_page.eq.notes`);
    } catch (e) {
      console.error("note render/push failed:", e);
    }
  });
}

/** PostgREST filter for notes on the frame: not taken down, not expired. */
export const activeNotes = () => `expires_at.is.null,expires_at.gt.${new Date().toISOString()}`;

/**
 * Store a note (text, drawing, or both) for `owner`. The drawing is uploaded first and removed again
 * if the row can't be written, so there are never orphan files or rows pointing at nothing.
 */
export async function postNote(n: { owner: string; body: string; author: string | null; viaLink: boolean; expiresAt: string | null; doodle: Buffer | null }) {
  const db = createAdminClient();
  const id = randomUUID();
  const path = n.doodle ? doodlePath(n.owner, id) : null;
  if (path && n.doodle) await storeDoodle(path, n.doodle);
  const { error } = await db.from("notes").insert({ id, user_id: n.owner, body: n.body, author: n.author, via_link: n.viaLink, expires_at: n.expiresAt, doodle_path: path });
  if (error) {
    await deleteDoodles([path]);
    throw new Error(error.message);
  }
  await pruneNotes(n.owner);
  return id;
}

/** History is kept 90 days after a note leaves the frame, unless it's saved. */
export async function pruneNotes(owner: string) {
  const db = createAdminClient();
  const cutoff = new Date(Date.now() - 90 * 86_400_000).toISOString();
  const { data: old } = await db
    .from("notes")
    .select("id, doodle_path")
    .eq("user_id", owner)
    .eq("saved", false)
    .or(`removed_at.lt.${cutoff},expires_at.lt.${cutoff}`)
    .limit(200);
  if (!old?.length) return;
  await db.from("notes").delete().in("id", old.map((o) => o.id));
  await deleteDoodles(old.map((o) => o.doodle_path));
}

/**
 * The frame just showed its Notes page: the notes drawn on it (the newest four active ones at
 * render time) are now "seen on the frame". Called from the device ack; no button needed.
 */
export async function markNotesSeen(owner: string, etag: unknown) {
  const db = createAdminClient();
  const { data: page } = await db.from("rendered_pages").select("rendered_at, etag").eq("user_id", owner).eq("page", "notes").maybeSingle();
  // Only the picture the frame confirms it is showing counts (a cached older Notes page doesn't).
  if (!page?.rendered_at || typeof etag !== "string" || etag !== page.etag) return;
  const now = new Date().toISOString();
  const { data: shown } = await db
    .from("notes")
    .select("id, seen_at")
    .eq("user_id", owner)
    .is("removed_at", null)
    .or(`expires_at.is.null,expires_at.gt.${now}`)
    .lte("created_at", page.rendered_at)
    .order("created_at", { ascending: false })
    .limit(4);
  const unseen = (shown ?? []).filter((n) => !n.seen_at).map((n) => n.id);
  if (unseen.length) await db.from("notes").update({ seen_at: now }).in("id", unseen);
}
