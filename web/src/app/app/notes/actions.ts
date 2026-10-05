"use server";

import { revalidatePath } from "next/cache";
import { attempt, requireUser, UserError } from "@/lib/auth";
import { AUTHOR_MAX, NOTE_MAX, cleanNoteText, expiryFor, newFamilyLink, postNote, removeFamilyLink, showNewNote } from "@/lib/notes";
import { cleanDoodle, deleteDoodles, DoodleError } from "@/lib/doodle";
import { queueRender } from "@/lib/data/queue-render";

export async function addNote(input: { body: unknown; author: unknown; lifetime: unknown; doodle?: unknown }) {
  return attempt(async () => {
    const { user } = await requireUser(); // before any decoding: signed-in, invited users only
    const body = cleanNoteText(input.body, NOTE_MAX);
    let doodle: Buffer | null;
    try {
      doodle = await cleanDoodle(input.doodle);
    } catch (e) {
      if (e instanceof DoodleError) throw new UserError(e.message);
      throw e;
    }
    if (!body && !doodle) throw new UserError("Write a note or draw something first (emoji can't be shown on the frame).");
    const author = cleanNoteText(input.author, AUTHOR_MAX) || null;
    await postNote({ owner: user.id, body, author, viaLink: false, expiresAt: expiryFor(input.lifetime), doodle });
    showNewNote(user.id);
    revalidatePath("/app/notes");
  });
}

/** Reply to a note (two-way notes): the writer sees it on their family-link page. */
export async function replyToNote(noteId: unknown, body: unknown) {
  return attempt(async () => {
    if (typeof noteId !== "string") throw new UserError("Unknown note.");
    const text = cleanNoteText(body, NOTE_MAX);
    if (!text) throw new UserError("Write a reply first (emoji can't be shown).");
    const { supabase, user } = await requireUser();
    const author = ((user.user_metadata?.full_name as string | undefined)?.split(" ")[0] ?? "").slice(0, 30) || null;
    const { error } = await supabase.from("note_replies").insert({ note_id: noteId, user_id: user.id, body: text, author }); // RLS: own notes only
    if (error) throw new UserError("Couldn't send that reply.");
    revalidatePath("/app/notes");
  });
}

/** Takes a note off the frame. It stays in History (saved notes forever, others for 90 days). */
export async function removeNote(id: unknown) {
  return attempt(async () => {
    if (typeof id !== "string") throw new UserError("Unknown note.");
    const { supabase, user } = await requireUser();
    const { error } = await supabase.from("notes").update({ removed_at: new Date().toISOString() }).eq("id", id).is("removed_at", null); // RLS: own notes only
    if (error) throw new Error(error.message);
    queueRender(user.id);
    revalidatePath("/app/notes");
  });
}

export async function saveNote(id: unknown, saved: unknown) {
  return attempt(async () => {
    if (typeof id !== "string") throw new UserError("Unknown note.");
    const { supabase } = await requireUser();
    const { error } = await supabase.from("notes").update({ saved: saved === true }).eq("id", id);
    if (error) throw new Error(error.message);
    revalidatePath("/app/notes");
  });
}

/** Puts a past note back on the frame as the newest, for a day. */
export async function showAgain(id: unknown) {
  return attempt(async () => {
    if (typeof id !== "string") throw new UserError("Unknown note.");
    const { supabase, user } = await requireUser();
    const { data, error } = await supabase
      .from("notes")
      .update({ removed_at: null, created_at: new Date().toISOString(), expires_at: expiryFor("1d") })
      .eq("id", id)
      .select("id");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new UserError("That note is gone.");
    showNewNote(user.id);
    revalidatePath("/app/notes");
  });
}

/** Deletes a note and its drawing for good. */
export async function deleteNote(id: unknown) {
  return attempt(async () => {
    if (typeof id !== "string") throw new UserError("Unknown note.");
    const { supabase, user } = await requireUser();
    const { data, error } = await supabase.from("notes").delete().eq("id", id).select("doodle_path"); // RLS: own notes only
    if (error) throw new Error(error.message);
    await deleteDoodles((data ?? []).map((d) => d.doodle_path));
    queueRender(user.id);
    revalidatePath("/app/notes");
  });
}

/** Turns the family link off: the old link stops working, nothing replaces it. */
export async function turnOffFamilyLink() {
  return attempt(async () => {
    const { user } = await requireUser();
    await removeFamilyLink(user.id);
    revalidatePath("/app/notes");
  });
}

/** Creates (or replaces) the family link. The token is returned once; only its hash is kept. */
export async function makeFamilyLink() {
  return attempt(async () => {
    const { user } = await requireUser();
    return { token: await newFamilyLink(user.id) };
  });
}
