"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

/** Rename runs as the user: RLS + the column grant allow changing only `name` on their own frame. */
export async function renameFrame(id: string, name: string): Promise<{ error?: string }> {
  const clean = name.trim().slice(0, 40);
  if (!clean) return { error: "Give your frame a name." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("devices").update({ name: clean }).eq("id", id).select("id");
  if (error || !data?.length) return { error: "Couldn't rename this frame." };
  revalidatePath("/app");
  return {};
}
