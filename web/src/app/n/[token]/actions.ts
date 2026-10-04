"use server";

import { headers } from "next/headers";
import { allow } from "@/lib/device/rate-limit";
import { AUTHOR_MAX, FAMILY_LIFETIMES, NOTE_MAX, activeLinkOwner, cleanNoteText, expiryFor, showNewNote } from "@/lib/notes";
import { hashToken } from "@/lib/device/tokens";
import { createAdminClient } from "@/lib/supabase/admin";

/** Post through a family link: no sign-in, so the link token is the only credential. */
export async function postViaLink(input: { token: unknown; body: unknown; author: unknown; lifetime: unknown }): Promise<{ ok?: true; error?: string }> {
  try {
    // Validate first, so empty or junk requests never touch the rate limits.
    const body = cleanNoteText(input.body, NOTE_MAX);
    if (!body) return { error: "Write a note first (emoji can't be shown on the frame)." };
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

    const { error } = await createAdminClient()
      .from("notes")
      .insert({ user_id: owner, body, author, via_link: true, expires_at: expiryFor(input.lifetime, FAMILY_LIFETIMES) });
    if (error) throw new Error(error.message);
    showNewNote(owner);
    return { ok: true };
  } catch (e) {
    console.error("family note failed:", e);
    return { error: "Something went wrong. Try again." };
  }
}
