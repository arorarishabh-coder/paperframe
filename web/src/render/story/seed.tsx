/**
 * "Plum and the Tiny Seed" (story 2, 2026-10-06): an original picture book for small children.
 * Plum finds a seed, plants it, and with rain, sun and a lot of waiting it grows into a sunflower
 * taller than Plum. She shares it with Little Bird (from story 1) and saves one seed to plant again.
 * Patience and growing; join-in line: "Grow, little seed, grow!"
 */
import { GROUND, type Story, type StoryPageDef } from "./parts";
import { Bird, Cat, Cloud, Flower, Grass, Ground, Mound, Note, Plant, RainCloud, Seed, Snail, Spade, Sun, Sunflower } from "./parts";

const BED = 262; // where the seed is planted

const PAGES: StoryPageDef[] = [
  {
    cover: true,
    text: ["Plum and the", "Tiny Seed"],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 340, 368] })}
        {Sun({ x: 60, y: 32 })}
        {Sunflower({ x: BED, h: 118, r: 16 })}
        {Bird({ x: BED, y: GROUND - 118 - 26, s: 0.85 })}
        {Cat({ x: 150, k: 1.15, eyes: "happy", leaf: true })}
        {Flower({ x: 330 })}
        {Flower({ x: 346, solid: true })}
      </g>
    ),
  },
  {
    text: ["One morning, Plum found", "a tiny seed."],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 330, 360] })}
        {Sun({ x: 352, y: 32 })}
        {Cloud({ x: 50, y: 36, s: 0.8 })}
        {Cat({ x: 170, k: 1.15, eyes: "down", leaf: true })}
        {Seed({ x: 238, sparkle: true })}
      </g>
    ),
  },
  {
    text: ["She dug a little hole", "and tucked it in."],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 350] })}
        {Sun({ x: 352, y: 32 })}
        {Cat({ x: 160, k: 1.1, eyes: "happy", leaf: true })}
        {Mound({ x: BED })}
        {Spade({ x: 318 })}
      </g>
    ),
  },
  {
    text: ["Pat, pat, pat."],
    refrain: "“Sleep well, little seed.”",
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 350] })}
        {Cat({ x: 180, k: 1.1, eyes: "happy", leaf: true })}
        {Mound({ x: BED })}
        <path d={`M${BED - 14} ${GROUND - 26} q4 -6 8 0 M${BED + 4} ${GROUND - 32} q4 -6 8 0 M${BED + 18} ${GROUND - 24} q4 -6 8 0`} />
        <path d={`M${BED + 38} ${GROUND - 54} c-4 -7 -14 -1 -7 6 l7 6 l7 -6 c7 -7 -3 -13 -7 -6 z`} fill="#000" />
      </g>
    ),
  },
  {
    text: ["Plip, plop!", "The rain gave it a drink."],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 350] })}
        {RainCloud({ x: BED - 22, y: 46, s: 1.1 })}
        {Mound({ x: BED })}
        {Cat({ x: 110, k: 1.05, eyes: "up", leaf: true })}
      </g>
    ),
  },
  {
    text: ["The warm sun", "gave it a hug."],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 350] })}
        {Sun({ x: BED, y: 46, r: 17 })}
        <path d={`M${BED - 22} ${GROUND - 46} l-6 10 M${BED} ${GROUND - 40} v12 M${BED + 22} ${GROUND - 46} l6 10`} strokeDasharray="3 4" />
        {Mound({ x: BED })}
        {Cat({ x: 110, k: 1.05, eyes: "happy", leaf: true })}
      </g>
    ),
  },
  {
    text: ["Plum waited, and waited."],
    refrain: "“Grow, little seed, grow!”",
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 360] })}
        {Cloud({ x: 60, y: 34, s: 0.7 })}
        {Cloud({ x: 300, y: 26, s: 0.6 })}
        {Cat({ x: 170, k: 1.1, eyes: "open", leaf: true })}
        {Mound({ x: BED })}
        {Snail({ x: 330 })}
      </g>
    ),
  },
  {
    text: ["Then, one morning…", "a tiny green shoot!"],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 360] })}
        {Sun({ x: 352, y: 32 })}
        {Cat({ x: 160, k: 1.1, eyes: "wide", leaf: true })}
        {Mound({ x: BED })}
        {Plant({ x: BED, h: 38, leaves: 2 })}
        <path d={`M${BED - 22} ${GROUND - 50} l-4 -5 M${BED} ${GROUND - 56} v-6 M${BED + 22} ${GROUND - 50} l4 -5`} />
      </g>
    ),
  },
  {
    text: ["It grew, and grew…"],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 360] })}
        {Sun({ x: 352, y: 32 })}
        {Cat({ x: 150, k: 1.05, eyes: "up", leaf: true })}
        {Plant({ x: BED, h: 70, leaves: 3 })}
      </g>
    ),
  },
  {
    text: ["…until it was", "taller than Plum!"],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 360] })}
        {Plant({ x: BED, h: 128, leaves: 4, bud: true })}
        {Cat({ x: 178, k: 1.05, eyes: "up", leaf: true })}
      </g>
    ),
  },
  {
    text: ["Pop! A big,", "happy sunflower!"],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 360] })}
        {Sun({ x: 60, y: 32 })}
        {Sunflower({ x: BED, h: 120, r: 18 })}
        {Cat({ x: 160, k: 1.1, eyes: "happy", leaf: true })}
        {Flower({ x: 340 })}
        {Flower({ x: 356, solid: true })}
      </g>
    ),
  },
  {
    text: ["Little Bird came to say hello.", "They shared the seeds."],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 360] })}
        {Sunflower({ x: BED, h: 120, r: 18 })}
        {Bird({ x: BED, y: GROUND - 120 - 28, s: 0.9 })}
        {Note({ x: BED + 40, y: 38 })}
        {Cat({ x: 160, k: 1.1, eyes: "happy", leaf: true })}
        {Seed({ x: 222 })}
        {Seed({ x: 300, y: GROUND - 3 })}
      </g>
    ),
  },
  {
    text: ["And Plum saved one,", "to plant again.", "The End."],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 360] })}
        {Sun({ x: 352, y: 32 })}
        {Sunflower({ x: 300, h: 110, r: 16 })}
        {Cat({ x: 160, k: 1.1, eyes: "down", leaf: true })}
        {Seed({ x: 222, sparkle: true })}
      </g>
    ),
  },
];

export const SEED: Story = {
  id: "seed",
  title: "Plum and the Tiny Seed",
  blurb: "Plum plants a tiny seed and waits, and waits, until something wonderful grows.",
  pages: PAGES,
};
