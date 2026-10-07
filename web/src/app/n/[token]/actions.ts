"use server";

import { headers } from "next/headers";
import { allow } from "@/lib/device/rate-limit";
import { FAMILY_LIFETIMES, NOTE_MAX, activeMember, cleanNoteText, expiryFor, postNote, showNewNote } from "@/lib/notes";
import { cleanDoodle, DoodleError } from "@/lib/doodle";
import { hashToken } from "@/lib/device/tokens";
import { createAdminClient } from "@/lib/supabase/admin";
import { noteWhen } from "@/lib/notes-text";

/** Post through a person's family link: no sign-in, so the link token is the only credential. Signed with their name. */
export async function postViaLink(input: { token: unknown; body: unknown; lifetime: unknown; doodle?: unknown }): Promise<{ ok?: true; id?: string; error?: string }> {
  try {
    // Validate first, so empty or junk requests never touch the rate limits.
    const body = cleanNoteText(input.body, NOTE_MAX);
    const drew = typeof input.doodle === "string" && input.doodle.length > 0;
    if (!body && !drew) return { error: "Write a note or draw something first (emoji can't be shown on the frame)." };
    if (typeof input.token !== "string") return { error: "This link no longer works. Ask for a new one." };

    // Vercel sets x-real-ip itself; x-forwarded-for's first hop can be supplied by the client.
    const h = await headers();
    const ip = h.get("x-real-ip") || h.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "local";
    if (!(await allow(`note-ip:${ip}`, 20, 3600))) return { error: "Lots of notes just now. Try again in a little while." };
    const member = await activeMember(input.token);
    if (!member) return { error: "This link no longer works. Ask for a new one." };
    const owner = member.owner;
    // Per link (a leaked link is capped on its own) and per frame.
    if (!(await allow(`note-token:${hashToken(input.token).slice(0, 16)}`, 30, 3600)) || !(await allow(`note-link:${owner}`, 60, 3600))) {
      return { error: "Lots of notes just now. Try again in a little while." };
    }

    // Decode the drawing only after the rate limits (it's the one costly step).
    let doodle: Buffer | null;
    try {
      doodle = await cleanDoodle(input.doodle);
    } catch (e) {
      if (e instanceof DoodleError) return { error: e.message };
      throw e;
    }
    if (!body && !doodle) return { error: "Write a note or draw something first (emoji can't be shown on the frame)." };
    const id = await postNote({ owner, body, author: member.name, viaLink: true, memberId: member.memberId, expiresAt: expiryFor(input.lifetime, FAMILY_LIFETIMES), doodle });
    await createAdminClient().from("family_members").update({ last_used_at: new Date().toISOString() }).eq("id", member.memberId);
    showNewNote(owner);
    return { ok: true, id };
  } catch (e) {
    console.error("family note failed:", e);
    return { error: "Something went wrong. Try again." };
  }
}

export type ThreadNote = { id: string; text: string; drawing: boolean; when: string; seen: string | null; replies: { body: string; author: string | null; when: string }[] };

/**
 * The person's whole conversation with the frame: every note they sent through their link (newest
 * first, up to 60), when it was on the frame, and the household's replies. Read from the server, so
 * it's all there on any phone the link is opened on. Only this person's notes are ever returned.
 */
export async function conversation(input: { token: unknown }): Promise<{ notes?: ThreadNote[]; who?: string; error?: string }> {
  try {
    const h = await headers();
    const ip = h.get("x-real-ip") || h.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "local";
    if (!(await allow(`note-status:${ip}`, 240, 3600))) return { error: "Lots of checks just now. Try again in a little while." };
    const member = await activeMember(input.token);
    if (!member) return { error: "This link no longer works. Ask for a new one." };
    const db = createAdminClient();
    const { data: s } = await db.from("settings").select("timezone").eq("user_id", member.owner).maybeSingle();
    const tz = (s?.timezone as string | undefined) ?? "UTC";
    let q = db
      .from("notes")
      .select("id, body, doodle_path, created_at, seen_at")
      .eq("user_id", member.owner)
      .eq("member_id", member.memberId);
    // A person migrated from the old shared link only sees notes from then on (0036).
    if (member.visibleFrom) q = q.gte("created_at", member.visibleFrom);
    const { data: notes } = await q.order("created_at", { ascending: false }).limit(60);
    const { data: replies } = notes?.length ? await db.from("note_replies").select("note_id, body, author, created_at").in("note_id", notes.map((n) => n.id)).order("created_at") : { data: [] };
    return {
      who: member.name,
      notes: (notes ?? []).map((n) => ({
        id: n.id,
        text: n.body,
        drawing: !!n.doodle_path,
        when: noteWhen(n.created_at, tz),
        seen: n.seen_at ? noteWhen(n.seen_at, tz) : null,
        replies: (replies ?? []).filter((r) => r.note_id === n.id).map((r) => ({ body: r.body, author: r.author, when: noteWhen(r.created_at, tz) })),
      })),
    };
  } catch (e) {
    console.error("note conversation failed:", e);
    return { error: "Couldn't load your messages just now." };
  }
}
