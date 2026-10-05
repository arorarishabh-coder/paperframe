"use server";

import { revalidatePath } from "next/cache";
import { attempt, requireUser, UserError } from "@/lib/auth";
import { queueRender } from "@/lib/data/queue-render";
import { cleanNoteText } from "@/lib/notes-text";
import { cityOf, currentZone, validZone, WORLD_MAX } from "@/lib/world-clocks";

/** Save the World Clock places (order kept). An empty list takes the page off the frame. */
export async function saveWorldClocks(input: unknown) {
  return attempt(async () => {
    if (!Array.isArray(input)) throw new UserError("Invalid request.");
    if (input.length > WORLD_MAX) throw new UserError(`Up to ${WORLD_MAX} places.`);
    const places = input.map((raw, i) => {
      const tz = (raw as { tz?: unknown })?.tz;
      if (!validZone(tz)) throw new UserError(`Place ${i + 1}: pick a time zone from the list.`);
      const zone = currentZone(tz); // stored by its current IANA name (frames may not know old ones)
      const label = cleanNoteText((raw as { label?: unknown })?.label, 30) || cityOf(zone);
      return { label, tz: zone };
    });
    const { supabase, user } = await requireUser();
    const { error } = await supabase.from("settings").update({ world_clocks: places }).eq("user_id", user.id);
    if (error) throw new Error(error.message);
    queueRender(user.id);
    revalidatePath("/app/settings");
    return { count: places.length };
  });
}
