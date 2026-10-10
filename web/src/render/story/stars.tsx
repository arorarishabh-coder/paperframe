/**
 * "Plum Counts the Stars" (story 3, 2026-10-09): an original bedtime picture book for small children.
 * The sun goes down but Plum isn't sleepy, so Little Bird helps her count the stars coming out,
 * one over each place from the earlier books (the apple tree, the ducks' pond, the sunflower).
 * By five, Plum is asleep. Counting 1–5 and winding down; join-in line: "One more star, and then to bed!"
 */
import { GROUND, PAPER, SW, type Story, type StoryPageDef } from "./parts";
import { Bird, Cat, Duck, Flower, Grass, Ground, Hill, Moon, Pond, SleepingCat, Speck, Star, Sunflower, Sunset, Tree, Zzz } from "./parts";

const SPECKS: [number, number][] = [
  [30, 20],
  [96, 52],
  [150, 14],
  [212, 40],
  [262, 18],
  [318, 56],
  [376, 30],
];
const Sky = (skip: number[] = []) => SPECKS.filter((_, i) => !skip.includes(i)).map(([x, y]) => Speck({ x, y }));

const PAGES: StoryPageDef[] = [
  {
    cover: true,
    text: ["Plum Counts", "the Stars"],
    art: (
      <g>
        {Ground()}
        {Hill({ x: 200, w: 210, h: 30 })}
        {Moon({ x: 340, y: 38, r: 20 })}
        {Star({ x: 70, y: 30, r: 7, twinkle: true })}
        {Star({ x: 128, y: 58, r: 5 })}
        {Star({ x: 196, y: 22, r: 6 })}
        {Star({ x: 262, y: 48, r: 5 })}
        {Speck({ x: 30, y: 70 })}
        {Speck({ x: 300, y: 18 })}
        {Cat({ x: 186, y: GROUND - 26, k: 1, eyes: "up" })}
        {Bird({ x: 252, y: GROUND - 28, s: 0.85 })}
      </g>
    ),
  },
  {
    text: ["The sun said goodnight", "and slipped away."],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 230] })}
        {Sunset({ x: 300, r: 22 })}
        {Cat({ x: 140, k: 1.1, eyes: "happy" })}
      </g>
    ),
  },
  {
    text: ["It was bedtime.", "But Plum was not", "one bit sleepy."],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 350] })}
        {Moon({ x: 320, y: 40, r: 18 })}
        {Cat({ x: 170, k: 1.15, eyes: "wide" })}
        {Flower({ x: 330 })}
        {Flower({ x: 346, solid: true })}
      </g>
    ),
  },
  {
    text: ["Little Bird fluttered down.", "“Let's count the stars!”"],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 350] })}
        {Moon({ x: 330, y: 36, r: 16 })}
        {Cat({ x: 150, k: 1.1, eyes: "up" })}
        {Bird({ x: 236, y: 70, s: 1.05 })}
        <path d="M216 52 q-6 -10 -16 -6 M222 46 q-2 -12 -12 -14" />
      </g>
    ),
  },
  {
    text: ["One star, over", "the apple tree."],
    refrain: "“One more star, and then to bed!”",
    art: (
      <g>
        {Ground()}
        <g transform={`translate(${250 * 0.2} ${GROUND * 0.2}) scale(0.8)`} strokeWidth={SW / 0.8}>{Tree({ x: 250 })}</g>
        {Star({ x: 252, y: 18, r: 8, twinkle: true })}
        {Cat({ x: 96, k: 1.05, eyes: "up" })}
        {Bird({ x: 140, y: 82, s: 0.85 })}
      </g>
    ),
  },
  {
    text: ["Two stars, over the pond,", "where the ducks were dreaming."],
    refrain: "“One more star, and then to bed!”",
    art: (
      <g>
        {Pond({ x0: 160, x1: 370 })}
        {Duck({ x: 210, y: GROUND - 2, s: 0.9 })}
        {Duck({ x: 300, y: GROUND - 3, s: 0.9 })}
        {Zzz({ x: 236, y: 118 })}
        {Star({ x: 220, y: 30, r: 7, twinkle: true })}
        {Star({ x: 310, y: 22, r: 7, twinkle: true })}
        {Cat({ x: 84, k: 1, eyes: "up" })}
      </g>
    ),
  },
  {
    text: ["Three stars, over", "the sleepy sunflower."],
    refrain: "“One more star, and then to bed!”",
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 360] })}
        {Sunflower({ x: 270, h: 104, r: 15 })}
        {Star({ x: 220, y: 20, r: 7, twinkle: true })}
        {Star({ x: 300, y: 14, r: 7, twinkle: true })}
        {Star({ x: 350, y: 46, r: 7, twinkle: true })}
        {Cat({ x: 130, k: 1.05, eyes: "up" })}
        {Bird({ x: 178, y: 92, s: 0.8 })}
      </g>
    ),
  },
  {
    text: ["Four stars, over the hill.", "Plum gave a big, big yawn."],
    refrain: "“One more star, and then to bed!”",
    art: (
      <g>
        {Ground()}
        {Hill({ x: 280, w: 200, h: 34 })}
        {Star({ x: 200, y: 26, r: 6 })}
        {Star({ x: 250, y: 14, r: 6 })}
        {Star({ x: 306, y: 22, r: 6 })}
        {Star({ x: 356, y: 40, r: 6 })}
        {Cat({ x: 110, k: 1.1, eyes: "happy" })}
        <ellipse cx={110} cy={113.5} rx={4.5} ry={5.5} fill={PAPER} stroke="none" />
        <ellipse cx={110} cy={114} rx={3} ry={4.2} fill="#000" />
      </g>
    ),
  },
  {
    text: ["“Five…” said Plum,", "very softly.", "Her eyes closed."],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [60, 350] })}
        {Moon({ x: 330, y: 40, r: 18 })}
        {Star({ x: 110, y: 40, r: 7, twinkle: true })}
        {Star({ x: 50, y: 22, r: 5 })}
        {Star({ x: 176, y: 18, r: 5 })}
        {Star({ x: 232, y: 50, r: 5 })}
        {Star({ x: 282, y: 24, r: 5 })}
        {SleepingCat({ x: 190, k: 1.2 })}
        {Bird({ x: 262, y: GROUND - 10, s: 0.85 })}
      </g>
    ),
  },
  {
    text: ["Little Bird tucked", "a leaf blanket", "over Plum."],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [60, 350] })}
        {Moon({ x: 330, y: 40, r: 18 })}
        {Sky([5, 6])}
        {SleepingCat({ x: 190, k: 1.2, blanket: true })}
        {Bird({ x: 262, y: GROUND - 10, s: 0.85 })}
        <path d="M246 112 c-4 -7 -14 -1 -7 6 l7 6 l7 -6 c7 -7 -3 -13 -7 -6 z" fill="#000" />
      </g>
    ),
  },
  {
    text: ["And all the stars", "came out to watch over her."],
    art: (
      <g>
        {Ground()}
        {Moon({ x: 200, y: 36, r: 20 })}
        {Star({ x: 60, y: 30, r: 6 })}
        {Star({ x: 120, y: 60, r: 5 })}
        {Star({ x: 280, y: 58, r: 5 })}
        {Star({ x: 340, y: 26, r: 6 })}
        {Star({ x: 30, y: 70, r: 5 })}
        {Star({ x: 150, y: 20, r: 5 })}
        {Star({ x: 250, y: 18, r: 5 })}
        {Star({ x: 376, y: 66, r: 5 })}
        {Sky([1, 2, 3, 4, 6])}
        {SleepingCat({ x: 160, k: 1.05, blanket: true })}
        {Zzz({ x: 196, y: 104 })}
        {Bird({ x: 252, y: GROUND - 8, s: 0.8 })}
      </g>
    ),
  },
  {
    text: ["Sleep tight, Plum.", "The End."],
    art: (
      <g>
        {Ground()}
        {Moon({ x: 300, y: 42, r: 22 })}
        {Sky([5])}
        {Star({ x: 120, y: 34, r: 7, twinkle: true })}
        {SleepingCat({ x: 170, k: 1.3, blanket: true })}
        {Zzz({ x: 214, y: 92 })}
      </g>
    ),
  },
];

export const STARS: Story = {
  id: "stars",
  title: "Plum Counts the Stars",
  blurb: "Plum isn't sleepy, so Little Bird helps her count the stars: one, two, three, four… five.",
  pages: PAGES,
};
