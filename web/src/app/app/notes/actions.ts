"use server";

import { revalidatePath } from "next/cache";
import { attempt, requireUser, UserError } from "@/lib/auth";
import { AUTHOR_MAX, NOTE_MAX, cleanNoteText, expiryFor, newFamilyLink, removeFamilyLink, showNewNote } from "@/lib/notes";
import { queueRender } from "@/lib/data/queue-render";

export async function addNote(input: { body: unknown; author: unknown; lifetime: unknown }) {
  return attempt(async () => {
    const body = cleanNoteText(input.body, NOTE_MAX);
    if (!body) throw new UserError("Write a note first (emoji can't be shown on the frame).");
    const author = cleanNoteText(input.author, AUTHOR_MAX) || null;
    const { supabase, user } = await requireUser();
    const { error } = await supabase.from("notes").insert({ user_id: user.id, body, author, expires_at: expiryFor(input.lifetime) });
    if (error) throw new Error(error.message);
    showNewNote(user.id);
    revalidatePath("/app/notes");
  });
}

export async function removeNote(id: unknown) {
  return attempt(async () => {
    if (typeof id !== "string") throw new UserError("Unknown note.");
    const { supabase, user } = await requireUser();
    const { error } = await supabase.from("notes").delete().eq("id", id); // RLS: own notes only
    if (error) throw new Error(error.message);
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
