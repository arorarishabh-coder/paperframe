"use server";

import { revalidatePath } from "next/cache";
import { attempt, requireUser, UserError } from "@/lib/auth";
import { fetchCalendar, MAX_FEEDS, normalizeCalendarUrl, saveFeedEvents, userTimezone } from "@/lib/data/calendar";
import { queueRender } from "@/lib/data/queue-render";
import { createAdminClient } from "@/lib/supabase/admin";
import { cleanNoteText } from "@/lib/notes-text";

/**
 * Add a calendar by its private iCal link. The link is fetched once here (so a wrong link fails now,
 * with a clear message, not silently later), then kept server-only and refreshed every 15 minutes.
 */
export async function addCalendar(input: { label: string; url: string }) {
  return attempt(async () => {
    const label = cleanNoteText(input?.label, 30) || "Calendar";
    const url = normalizeCalendarUrl(String(input?.url ?? ""));
    if (!url) throw new UserError("Paste the private iCal (ICS) link from Google Calendar, iCloud or Outlook.");
    const { user } = await requireUser();
    const db = createAdminClient(); // calendar_feeds is server-only: the links are secrets
    const { data: feeds } = await db.from("calendar_feeds").select("id, url").eq("user_id", user.id);
    if ((feeds ?? []).length >= MAX_FEEDS) throw new UserError(`Up to ${MAX_FEEDS} calendars.`);
    if ((feeds ?? []).some((f) => f.url === url)) throw new UserError("That calendar is already added.");
    let events;
    try {
      events = await fetchCalendar(url, await userTimezone(user.id));
    } catch (e) {
      throw new UserError((e as Error).message);
    }
    const { data: feed, error } = await db.from("calendar_feeds").insert({ user_id: user.id, label, url }).select("id, user_id").single();
    if (error || !feed) throw new Error(error?.message ?? "insert failed");
    await saveFeedEvents(feed, events);
    queueRender(user.id);
    revalidatePath("/app/settings");
    return { events: events.length };
  });
}

export async function removeCalendar(id: string) {
  return attempt(async () => {
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) throw new UserError("Unknown calendar.");
    const { user } = await requireUser();
    const { error } = await createAdminClient().from("calendar_feeds").delete().eq("id", id).eq("user_id", user.id); // events cascade
    if (error) throw new Error(error.message);
    queueRender(user.id);
    revalidatePath("/app/settings");
    return {};
  });
}
