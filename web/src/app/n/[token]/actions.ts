"use server";

import { headers } from "next/headers";
import { allow } from "@/lib/device/rate-limit";
import { AUTHOR_MAX, FAMILY_LIFETIMES, NOTE_MAX, activeLinkOwner, cleanNoteText, expiryFor, postNote, showNewNote } from "@/lib/notes";
import { cleanDoodle, DoodleError } from "@/lib/doodle";
import { hashToken } from "@/lib/device/tokens";
import { createAdminClient } from "@/lib/supabase/admin";
import { noteWhen } from "@/lib/notes-text";

/** Post through a family link: no sign-in, so the link token is the only credential. */
export async function postViaLink(input: { token: unknown; body: unknown; author: unknown; lifetime: unknown; doodle?: unknown }): Promise<{ ok?: true; id?: string; error?: string }> {
  try {
    // Validate first, so empty or junk requests never touch the rate limits.
    const body = cleanNoteText(input.body, NOTE_MAX);
    const drew = typeof input.doodle === "string" && input.doodle.length > 0;
    if (!body && !drew) return { error: "Write a note or draw something first (emoji can't be shown on the frame)." };
    const author = cleanNoteText(input.author, AUTHOR_MAX);
    if (!author) return { error: "Add your name so they know who it's from." };
    if (typeof input.token !== "string") return { error: "This link no longer works. Ask for a new one." };

    // Vercel sets x-real-ip itself; x-forwarded-for's first hop can be supplied by the client.
    const h = await headers();
    const ip = h.get("x-real-ip") || h.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "local";
    if (!(await allow(`note-ip:${ip}`, 20, 3600))) return { error: "Lots of notes just now. Try again in a little while." };
    const owner = await activeLinkOwner(input.token);
    if (!owner) return { error: "This link no longer works. Ask for a new one." };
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
    const id = await postNote({ owner, body, author, viaLink: true, expiresAt: expiryFor(input.lifetime, FAMILY_LIFETIMES), doodle });
    showNewNote(owner);
    return { ok: true, id }; // the sender's phone keeps it to show "seen" and replies
  } catch (e) {
    console.error("family note failed:", e);
    return { error: "Something went wrong. Try again." };
  }
}

export type SentNote = { id: string; text: string; drawing: boolean; when: string; seen: string | null; replies: { body: string; author: string | null; when: string }[] };

/**
 * Two-way notes for the family member: "seen on the frame" and the household's replies, for the
 * notes this phone sent (ids it kept). Only notes posted through this frame's link are answered,
 * so a link can't read anything else. Rate-limited like posting.
 */
export async function sentNoteStatus(input: { token: unknown; ids: unknown }): Promise<{ notes?: SentNote[]; error?: string }> {
  try {
    if (typeof input.token !== "string" || !Array.isArray(input.ids)) return { notes: [] };
    const ids = input.ids.filter((x): x is string => typeof x === "string" && /^[0-9a-f-]{36}$/.test(x)).slice(0, 20);
    if (!ids.length) return { notes: [] };
    const h = await headers();
    const ip = h.get("x-real-ip") || h.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "local";
    if (!(await allow(`note-status:${ip}`, 240, 3600))) return { error: "Lots of checks just now. Try again in a little while." };
    const owner = await activeLinkOwner(input.token);
    if (!owner) return { error: "This link no longer works. Ask for a new one." };
    const db = createAdminClient();
    const { data: s } = await db.from("settings").select("timezone").eq("user_id", owner).maybeSingle();
    const tz = (s?.timezone as string | undefined) ?? "UTC";
    const { data: notes } = await db
      .from("notes")
      .select("id, body, doodle_path, created_at, seen_at")
      .eq("user_id", owner)
      .eq("via_link", true)
      .in("id", ids)
      .gt("created_at", new Date(Date.now() - 30 * 86400e3).toISOString())
      .order("created_at", { ascending: false });
    const { data: replies } = notes?.length ? await db.from("note_replies").select("note_id, body, author, created_at").in("note_id", notes.map((n) => n.id)).order("created_at") : { data: [] };
    return {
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
    console.error("note status failed:", e);
    return { error: "Couldn't check your notes just now." };
  }
}
