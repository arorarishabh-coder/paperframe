"use server";

import { revalidatePath } from "next/cache";
import { attempt, requireUser } from "@/lib/auth";
import { newAppleKey } from "@/lib/apple";
import { createAdminClient } from "@/lib/supabase/admin";
import { queueRender } from "@/lib/data/queue-render";

/** Creates (or replaces) the shortcut's private key. Returned once; only its hash is stored. */
export async function makeAppleKey() {
  return attempt(async () => {
    const { user } = await requireUser();
    const key = await newAppleKey(user.id);
    revalidatePath("/app/settings");
    return { key };
  });
}

/** Disconnect the iPhone: the key stops working and the synced sleep + reminders are deleted. */
export async function disconnectIphone() {
  return attempt(async () => {
    const { user } = await requireUser();
    const db = createAdminClient();
    for (const t of ["apple_links", "sleep_nights", "reminder_lists"]) {
      const { error } = await db.from(t).delete().eq("user_id", user.id);
      if (error) throw new Error(`${t}: ${error.message}`);
    }
    queueRender(user.id); // take sleep and the reminders page off the frame now
    revalidatePath("/app/settings");
  });
}
