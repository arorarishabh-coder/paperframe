"use server";

import { revalidatePath } from "next/cache";
import { attempt, requireUser, UserError } from "@/lib/auth";

/** Rename runs as the user: RLS + the column grant allow changing only `name` on their own frame. */
export async function renameFrame(id: unknown, name: unknown) {
  return attempt(async () => {
    if (typeof id !== "string" || typeof name !== "string") throw new UserError("Invalid request.");
    const clean = name.trim().slice(0, 40);
    if (!clean) throw new UserError("Give your frame a name.");
    const { supabase } = await requireUser();
    const { data, error } = await supabase.from("devices").update({ name: clean }).eq("id", id).select("id");
    if (error || !data?.length) throw new UserError("Couldn't rename this frame.");
    revalidatePath("/app");
  });
}
