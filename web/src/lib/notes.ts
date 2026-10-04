import "server-only";
import { randomBytes } from "node:crypto";
import { after } from "next/server";
import { isAllowed } from "@/lib/access";
import { hashToken } from "@/lib/device/tokens";
import { renderUser } from "@/lib/data/jobs";
import { createAdminClient } from "@/lib/supabase/admin";

export { AUTHOR_MAX, FAMILY_LIFETIMES, NOTE_LIFETIMES, NOTE_MAX, cleanNoteText, expiryFor, noteUntil, noteWhen, type NoteLifetime } from "./notes-text";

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
