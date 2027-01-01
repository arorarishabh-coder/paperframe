"use server";

import { attempt, requireUser, UserError } from "@/lib/auth";
import { allow } from "@/lib/device/rate-limit";
import { endStory, getStory, isLive, startStory, turnStory } from "@/lib/story";
import { storyById } from "@/render/story";

export async function startStoryAction(storyId: unknown) {
  return attempt(async () => {
    if (!storyById(storyId)) throw new UserError("Unknown story.");
    const { user } = await requireUser();
    if (!(await allow(`story-start:${user.id}`, 10, 600))) throw new UserError("Please wait a moment before starting again.");
    const s = await startStory(user.id, storyId as string);
    return { page: s.page };
  });
}

/** Go to a page. Kept light: the frame already has every page, only the number travels. */
export async function turnStoryAction(page: unknown) {
  return attempt(async () => {
    if (typeof page !== "number" || !Number.isFinite(page)) throw new UserError("Unknown page.");
    const { user } = await requireUser();
    const s = await turnStory(user.id, page);
    if (!s) throw new UserError("The story has closed. Start it again.");
    return { page: s.page };
  });
}

export async function endStoryAction() {
  return attempt(async () => {
    const { user } = await requireUser();
    await endStory(user.id);
  });
}

/**
 * For the "on the frame" indicator: has the frame picked up this book? Set when it syncs the book
 * (0.2.6, page turns then arrive over its quiet line) or by an older frame's waiting request.
 */
export async function storyStatusAction() {
  return attempt(async () => {
    const { user } = await requireUser();
    const s = await getStory(user.id);
    if (!s || !isLive(s)) return { live: false, onFrame: false };
    return { live: true, onFrame: !!s.frame_seen_at && new Date(s.frame_seen_at).getTime() >= new Date(s.started_at).getTime() };
  });
}
