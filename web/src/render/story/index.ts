import { APPLES } from "./apples";
import { BIRTHDAY } from "./birthday";
import { BOAT } from "./boat";
import { DUCKLING } from "./duckling";
import { HIDE } from "./hide";
import { PLUM } from "./plum";
import { PUDDLE } from "./puddle";
import { SEASIDE } from "./seaside";
import { SEED } from "./seed";
import { SHADOW } from "./shadow";
import { SNOW } from "./snow";
import { SORRY } from "./sorry";
import { STARS } from "./stars";
import type { Story, StoryPageDef } from "./parts";

/** The stories a frame can show, in the order the app lists them (newest last). Never removed. */
export const STORIES: Record<string, Story> = { plum: PLUM, seed: SEED, stars: STARS, puddle: PUDDLE, apples: APPLES, snow: SNOW, hide: HIDE, duckling: DUCKLING,
  birthday: BIRTHDAY, shadow: SHADOW, boat: BOAT, sorry: SORRY, seaside: SEASIDE };

/** The story with this id, or null. Own keys only and a strict id shape ("toString" is not a story). */
export function storyById(id: unknown): Story | null {
  return typeof id === "string" && /^[a-z0-9-]{1,40}$/.test(id) && Object.hasOwn(STORIES, id) ? STORIES[id] : null;
}
export type { Story, StoryPageDef };
