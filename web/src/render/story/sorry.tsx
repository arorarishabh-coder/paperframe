/**
 * "Plum Says Sorry" (story 12, 2026-10-09): an original picture book for small children.
 * Little Bird builds a tower of pebbles; Plum runs by too fast and knocks it over. Both feel sad.
 * Plum takes a deep breath, says sorry, and offers to help; together they build it taller than
 * before. Big feelings, saying sorry, making it right. Counting pebbles 1–6.
 */
import { GROUND, type Story, type StoryPageDef } from "./parts";
import { Bird, Cat, Grass, Ground, Motion, Sun } from "./parts";
import { Heart, Mirror, Pebbles, Tear, Tumbled } from "./more";

const T = 250; // the tower

const PAGES: StoryPageDef[] = [
  {
    cover: true,
    text: ["Plum", "Says Sorry"],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 360] })}
        {Cat({ x: 150, k: 1.1, eyes: "happy" })}
        {Pebbles({ x: T, n: 6 })}
        {Bird({ x: T, y: GROUND - 63, s: 0.9 })}
        {Heart({ x: 200, y: 56, s: 1 })}
      </g>
    ),
  },
  {
    text: ["Little Bird built a tower", "of round, shiny pebbles."],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 360] })}
        {Sun({ x: 352, y: 32 })}
        {Pebbles({ x: T, n: 5 })}
        {Bird({ x: 200, y: GROUND - 6, s: 1 })}
      </g>
    ),
  },
  {
    text: ["“Look how tall it is!”", "cheeped Little Bird."],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 360] })}
        {Pebbles({ x: T, n: 5 })}
        {Bird({ x: T, y: GROUND - 56, s: 1 })}
      </g>
    ),
  },
  {
    text: ["Plum came running,", "zoom, zoom, zoom!"],
    art: (
      <g>
        {Ground()}
        {Pebbles({ x: T, n: 5 })}
        {Bird({ x: 310, y: GROUND - 6, s: 0.95 })}
        {Cat({ x: 140, k: 1.05, eyes: "happy" })}
        {Motion({ x: 100, y: 110 })}
      </g>
    ),
  },
  {
    text: ["Bump! Crash!", "Down came the pebbles."],
    art: (
      <g>
        {Ground()}
        {Tumbled({ x: T })}
        {Cat({ x: 160, k: 1.05, eyes: "wide" })}
        {Bird({ x: 330, y: GROUND - 6, s: 0.95 })}
        <path d={`M${T - 30} ${GROUND - 24} l-6 -6 M${T} ${GROUND - 28} v-8 M${T + 30} ${GROUND - 24} l6 -6`} />
      </g>
    ),
  },
  {
    text: ["Little Bird felt sad.", "Plum felt sad too."],
    art: (
      <g>
        {Ground()}
        {Tumbled({ x: T })}
        {Cat({ x: 140, k: 1.1, eyes: "down" })}
        {Mirror(330, Bird({ x: 330, y: GROUND - 6, s: 1 }))}
        {Tear({ x: 321.5, y: GROUND - 11.5 })}
      </g>
    ),
  },
  {
    text: ["Plum took a deep breath.", "“I'm sorry, Little Bird.", "I was going too fast.”"],
    art: (
      <g>
        {Ground()}
        {Tumbled({ x: 300 })}
        {Cat({ x: 150, k: 1.15, eyes: "open" })}
        {Mirror(230, Bird({ x: 230, y: GROUND - 6, s: 1 }))}
      </g>
    ),
  },
  {
    text: ["“Can I help you", "build it again?”"],
    art: (
      <g>
        {Ground()}
        {Tumbled({ x: 300 })}
        {Cat({ x: 150, k: 1.15, eyes: "happy" })}
        {Mirror(230, Bird({ x: 230, y: GROUND - 6, s: 1 }))}
        {Heart({ x: 196, y: 60, s: 1 })}
      </g>
    ),
  },
  {
    text: ["One pebble, two pebbles,", "three, four, five…"],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 360] })}
        {Cat({ x: 140, k: 1.1, eyes: "happy" })}
        {Pebbles({ x: T, n: 5 })}
        {Bird({ x: 300, y: GROUND - 6, s: 1 })}
      </g>
    ),
  },
  {
    text: ["…and six!", "Taller than before!"],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 360] })}
        {Sun({ x: 352, y: 32 })}
        {Cat({ x: 140, k: 1.1, eyes: "up" })}
        {Pebbles({ x: T, n: 6 })}
        {Bird({ x: T, y: GROUND - 64, s: 1 })}
      </g>
    ),
  },
  {
    text: ["“Thank you, Plum.”", "Friends fix things together.", "The End."],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 360] })}
        {Cat({ x: 150, k: 1.1, eyes: "happy" })}
        {Mirror(218, Bird({ x: 218, y: GROUND - 6, s: 1 }))}
        {Pebbles({ x: 290, n: 6 })}
        {Heart({ x: 182, y: 60, s: 1.1 })}
      </g>
    ),
  },
];

export const SORRY: Story = {
  id: "sorry",
  title: "Plum Says Sorry",
  blurb: "Plum runs too fast and knocks over Little Bird's pebble tower, then helps build it taller than before.",
  pages: PAGES,
};
