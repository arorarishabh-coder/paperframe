import { PLUM } from "./plum";
import { SEED } from "./seed";
import { STARS } from "./stars";
import type { Story, StoryPageDef } from "./parts";

/** The stories a frame can show, in the order the app lists them (newest last). Never removed. */
export const STORIES: Record<string, Story> = { plum: PLUM, seed: SEED, stars: STARS };

/** The story with this id, or null. Own keys only and a strict id shape ("toString" is not a story). */
export function storyById(id: unknown): Story | null {
  return typeof id === "string" && /^[a-z0-9-]{1,40}$/.test(id) && Object.hasOwn(STORIES, id) ? STORIES[id] : null;
}
export type { Story, StoryPageDef };
