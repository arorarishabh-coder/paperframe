import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import { after } from "next/server";
import { isAllowed } from "@/lib/access";
import { hashToken } from "@/lib/device/tokens";
import { renderUser } from "@/lib/data/jobs";
import { createAdminClient } from "@/lib/supabase/admin";
import { deleteDoodles, doodlePath, storeDoodle } from "@/lib/doodle";
import { decryptToken, encryptToken } from "@/lib/data/oauth";
import { wakeUserFrames } from "@/lib/device/wake";

export { DOODLE_H, DOODLE_W, AUTHOR_MAX, FAMILY_LIFETIMES, NOTE_LIFETIMES, NOTE_MAX, cleanNoteText, expiryFor, noteUntil, noteWhen, type NoteLifetime } from "./notes-text";

export type FamilyMember = { owner: string; memberId: string; name: string; visibleFrom: string | null };
const MEMBER_NAME_MAX = 30;
const TOKEN_RE = /^[A-Za-z0-9_-]{20,40}$/;

/** A person who can post to this frame through their own link (Mom, Sam…). Returns their link token. */
export async function addFamilyMember(userId: string, name: string): Promise<{ id: string; token: string }> {
  const db = createAdminClient();
  const { count } = await db.from("family_members").select("id", { count: "exact", head: true }).eq("user_id", userId);
  if ((count ?? 0) >= 20) throw new NoteLinkError("That's the most people one frame can have.");
  const token = randomBytes(18).toString("base64url");
  const { data, error } = await db
    .from("family_members")
    .insert({ user_id: userId, name: name.slice(0, MEMBER_NAME_MAX), token_hash: hashToken(token), token_enc: encryptToken(token) })
    .select("id")
    .single();
  if (error || !data) throw new Error(`family member: ${error?.message}`);
  return { id: data.id as string, token };
}

/** A new link for one person (the old one stops working). Also turns a switched-off link back on. */
export async function newMemberLink(userId: string, memberId: string): Promise<string> {
  const token = randomBytes(18).toString("base64url");
  const { data, error } = await createAdminClient()
    .from("family_members")
    .update({ token_hash: hashToken(token), token_enc: encryptToken(token), revoked_at: null })
    .eq("user_id", userId)
    .eq("id", memberId)
    .select("id");
  if (error || !data?.length) throw new NoteLinkError("Couldn't find that person.");
  return token;
}

/** The person's current link token, for Copy / Share in the app (null when off or never stored). */
export async function memberLinkToken(userId: string, memberId: string): Promise<string | null> {
  const { data } = await createAdminClient().from("family_members").select("token_enc, revoked_at").eq("user_id", userId).eq("id", memberId).maybeSingle();
  if (!data?.token_enc || data.revoked_at) return null;
  try {
    return decryptToken(data.token_enc as string);
  } catch {
    return null; // e.g. CALENDAR_TOKEN_KEY changed: a new link fixes it
  }
}

/** Stop one person's link. Their conversation stays in the app. */
export async function turnOffMemberLink(userId: string, memberId: string) {
  const { error } = await createAdminClient()
    .from("family_members")
    .update({ token_hash: null, token_enc: null, revoked_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("id", memberId);
  if (error) throw new Error(`family member: ${error.message}`);
}

/** The person (and frame owner) behind a link, or null if unknown, turned off, or the owner lost access. */
export async function activeMember(token: unknown): Promise<FamilyMember | null> {
  if (typeof token !== "string" || !TOKEN_RE.test(token)) return null;
  const db = createAdminClient();
  const { data } = await db.from("family_members").select("id, user_id, name, visible_from").eq("token_hash", hashToken(token)).is("revoked_at", null).maybeSingle();
  if (!data) return null;
  const { data: u } = await db.auth.admin.getUserById(data.user_id as string);
  if (!(await isAllowed(u.user?.email))) return null; // a link dies with its owner's access
  return { owner: data.user_id as string, memberId: data.id as string, name: data.name as string, visibleFrom: (data.visible_from as string | null) ?? null };
}

export class NoteLinkError extends Error {}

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
      await wakeUserFrames(userId);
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
export async function postNote(n: { owner: string; body: string; author: string | null; viaLink: boolean; memberId?: string | null; expiresAt: string | null; doodle: Buffer | null }) {
  const db = createAdminClient();
  const id = randomUUID();
  const path = n.doodle ? doodlePath(n.owner, id) : null;
  if (path && n.doodle) await storeDoodle(path, n.doodle);
  const { error } = await db.from("notes").insert({ id, user_id: n.owner, body: n.body, author: n.author, via_link: n.viaLink, member_id: n.memberId ?? null, expires_at: n.expiresAt, doodle_path: path });
  if (error) {
    await deleteDoodles([path]);
    throw new Error(error.message);
  }
  await pruneNotes(n.owner);
  return id;
}

/** History is kept 90 days after a note leaves the frame, unless it's saved. Family conversations are kept. */
export async function pruneNotes(owner: string) {
  const db = createAdminClient();
  const cutoff = new Date(Date.now() - 90 * 86_400_000).toISOString();
  const { data: old } = await db
    .from("notes")
    .select("id, doodle_path")
    .eq("user_id", owner)
    .eq("saved", false)
    .is("member_id", null) // a person's messages are their conversation history (user ask 2026-10-06)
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
