import { PLUM, type StoryPageDef } from "./plum";

export type Story = { id: string; title: string; pages: StoryPageDef[] };
/** The stories a frame can show (story experiment, 2026-10-06). */
export const STORIES: Record<string, Story> = { plum: PLUM };

/** The story with this id, or null. Own keys only and a strict id shape ("toString" is not a story). */
export function storyById(id: unknown): Story | null {
  return typeof id === "string" && /^[a-z0-9-]{1,40}$/.test(id) && Object.hasOwn(STORIES, id) ? STORIES[id] : null;
}
export type { StoryPageDef };
