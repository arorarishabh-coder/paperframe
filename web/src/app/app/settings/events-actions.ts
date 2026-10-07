"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { allow } from "@/lib/device/rate-limit";
import { attempt, requireUser, UserError } from "@/lib/auth";
import { queueRender } from "@/lib/data/queue-render";
import { isEventType, refreshEvents } from "@/lib/data/events";
import { cleanNoteText } from "@/lib/notes-text";

export type EventsInput = {
  place: { label: string; lat: number; lon: number } | null; // null = the weather city
  radius: number;
  when: "weekend" | "week" | "fortnight";
  types: string[];
  keywords: string[];
  family: boolean;
};

/** Save someone's local-events choices and fetch their events right away. */
export async function saveEvents(input: EventsInput) {
  return attempt(async () => {
    const p = input?.place;
    const place =
      p == null
        ? null
        : typeof p.lat === "number" && typeof p.lon === "number" && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180
          ? { label: cleanNoteText(p.label, 40) || "Chosen place", lat: +p.lat.toFixed(4), lon: +p.lon.toFixed(4) }
          : undefined;
    if (place === undefined) throw new UserError("Pick a place from the search results.");
    const radius = Number(input?.radius);
    if (!Number.isInteger(radius) || radius < 5 || radius > 100) throw new UserError("Pick a distance from 5 to 100 miles.");
    if (!["weekend", "week", "fortnight"].includes(input?.when)) throw new UserError("Pick when.");
    const types = [...new Set((input?.types ?? []).filter(isEventType))];
    if (!types.length) throw new UserError("Pick at least one kind of event.");
    const keywords = [...new Set((input?.keywords ?? []).map((k) => cleanNoteText(k, 40)).filter(Boolean))].slice(0, 5);
    const { supabase, user } = await requireUser();
    const { error } = await supabase
      .from("settings")
      .update({ events_place: place, events_radius: radius, events_when: input.when, events_types: types, events_keywords: keywords, events_family: input?.family !== false })
      .eq("user_id", user.id);
    if (error) throw new Error(error.message);
    // Events now, not in 30 minutes, without holding the Save button. Limited, so repeated saves
    // can't spend the shared Ticketmaster quota (the 30-minute job catches up otherwise).
    if (await allow(`events-save:${user.id}`, 10, 3600)) {
      after(async () => {
        await refreshEvents({ userId: user.id, force: true }).catch(() => {});
        queueRender(user.id);
      });
    }
    queueRender(user.id);
    revalidatePath("/app/settings");
  });
}
