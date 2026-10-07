/**
 * "Plum and the Runaway Hat" (story 1, 2026-10-06): an original picture book for small children.
 * Plum chases her stripy hat on a windy day and gives it to a little bird as a nest.
 */
import { INK, GROUND, SW, type Story, type StoryPageDef } from "./parts";
import { Bird, Cat, Cloud, Duck, Fence, Flower, Grass, Ground, Hat, LeafShape, Motion, NestShape, Note, Sun, Tree, Wind } from "./parts";

// ---------------------------------------------------------------- pages
const PAGES = [
  {
    cover: true,
    text: ["Plum and the", "Runaway Hat"],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 330, 360] })}
        {Sun({ x: 352, y: 28 })}
        {Flower({ x: 110 })}
        {Flower({ x: 128, solid: true })}
        {Cat({ x: 200, k: 1.25, eyes: "happy", hat: true })}
        {LeafShape(80, 70, 1.2)}
        {LeafShape(320, 52, 1)}
        {Wind({ x: 290, y: 96, s: 0.8 })}
      </g>
    ),
  },
  {
    text: ["This is Plum.", "Plum loves her stripy hat."],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [60, 300, 340] })}
        {Sun({ x: 60, y: 32 })}
        {Cloud({ x: 300, y: 32, s: 0.9 })}
        {Flower({ x: 120 })}
        {Flower({ x: 136, solid: true })}
        {Flower({ x: 300, solid: true })}
        {Cat({ x: 200, k: 1.2, eyes: "happy", hat: true })}
        <path d="M262 52 c-6 -10 -20 -2 -10 8 l10 9 l10 -9 c10 -10 -4 -18 -10 -8 z" fill={INK} />
      </g>
    ),
  },
  {
    text: ["Whoosh!", "Along came the wind."],
    art: (
      <g>
        {Ground()}
        {Wind({ x: 40, y: 40, s: 1.2 })}
        {Wind({ x: 290, y: 110, s: 0.8 })}
        {Cat({ x: 180, k: 1.2, eyes: "wide" })}
        {Hat({ x: 204, y: 34, k: 1.05, rot: 18 })}
        <path d="M176 26 l-6 -6 M186 20 l-2 -8 M228 22 l6 -6" />
      </g>
    ),
  },
  {
    text: ["Up, up went the hat."],
    refrain: "“Come back, hat!” said Plum.",
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [300, 350] })}
        {Cloud({ x: 40, y: 34, s: 0.8 })}
        {Cloud({ x: 150, y: 22, s: 0.6 })}
        {Cat({ x: 110, k: 1.1, eyes: "up" })}
        {Hat({ x: 300, y: 34, k: 0.95, rot: -24 })}
        {Wind({ x: 210, y: 52, s: 0.9 })}
        <path d="M262 64 q-6 6 -2 12 M280 72 q-4 8 2 12" />
      </g>
    ),
  },
  {
    text: ["Over the fence it flew."],
    refrain: "“Come back, hat!”",
    art: (
      <g>
        {Ground()}
        {Cloud({ x: 40, y: 30, s: 0.7 })}
        {Fence({ x0: 180, x1: 372 })}
        {Flower({ x: 150, solid: true })}
        {Cat({ x: 92, k: 1.05, eyes: "open" })}
        {Motion({ x: 40, y: 110 })}
        {Hat({ x: 300, y: 46, k: 0.85, rot: 12 })}
        {Wind({ x: 210, y: 30, s: 0.7 })}
      </g>
    ),
  },
  {
    text: ["Past the pond", "and three sleepy ducks."],
    refrain: "“Come back, hat!”",
    art: (
      <g>
        <path d={`M150 ${GROUND - 2} a110 9 0 0 1 220 0 a110 9 0 0 1 -220 0 z`} fill="url(#dots)" />
        <path d={`M8 ${GROUND} H150 M370 ${GROUND} H392`} />
        {Duck({ x: 196, y: GROUND - 2, s: 0.95 })}
        {Duck({ x: 258, y: GROUND - 4, s: 0.95 })}
        {Duck({ x: 318, y: GROUND - 2, s: 0.95 })}
        <path d="M232 112 q4 -6 8 0 M296 108 q4 -6 8 0" />
        <path d="M234 96 h7 l-7 8 h7 M298 92 h7 l-7 8 h7" />
        {Cat({ x: 70, k: 1, eyes: "open" })}
        {Hat({ x: 330, y: 40, k: 0.8, rot: -16 })}
      </g>
    ),
  },
  {
    text: ["Up, up, into", "the apple tree."],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 360] })}
        {Tree({ x: 230 })}
        {Hat({ x: 286, y: GROUND - 112, k: 0.7, rot: 8 })}
        {Cat({ x: 110, k: 1, eyes: "up" })}
      </g>
    ),
  },
  {
    text: ["Plum climbed.", "Plum stretched.", "Plum peeked inside…"],
    art: (
      <g>
        {Ground()}
        {Tree({ x: 230 })}
        {Hat({ x: 286, y: GROUND - 112, k: 0.7, rot: 8 })}
        {Cat({ x: 248, y: GROUND - 88, k: 0.62, eyes: "wide" })}
      </g>
    ),
  },
  {
    text: ["Inside the hat", "sat a tiny bird.", "Cheep!"],
    art: (
      <g>
        <path d="M60 128 C140 116 260 116 360 128" strokeWidth={SW * 3} />
        <g transform="translate(200 114) scale(2.1) translate(-60 -40)" strokeWidth={SW / 2.1}>
          {NestShape()}
        </g>
        {Bird({ x: 200, y: 104, s: 2 })}
        {Note({ x: 262, y: 60 })}
        {Note({ x: 290, y: 40 })}
      </g>
    ),
  },
  {
    text: ["“Keep it,” said Plum.", "“It makes a cosy home.”"],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [30, 350] })}
        {Flower({ x: 52 })}
        {Flower({ x: 160, solid: true })}
        {Sun({ x: 350, y: 30, r: 10 })}
        {Tree({ x: 230 })}
        <g transform={`translate(286 ${GROUND - 114}) scale(0.75) translate(-60 -40)`} strokeWidth={SW / 0.75}>
          {NestShape()}
        </g>
        {Bird({ x: 286, y: GROUND - 115, s: 0.75 })}
        {Cat({ x: 110, k: 1, eyes: "happy" })}
      </g>
    ),
  },
  {
    text: ["Whoosh! The wind", "brought Plum a new hat.", "The End."],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [50, 320, 350] })}
        {Sun({ x: 350, y: 30 })}
        {Flower({ x: 100 })}
        {Flower({ x: 116, solid: true })}
        {Flower({ x: 290 })}
        {Wind({ x: 40, y: 36, s: 0.9 })}
        {Cat({ x: 200, k: 1.2, eyes: "happy", leaf: true })}
        {LeafShape(320, 70, 0.9)}
      </g>
    ),
  },
];


export const PLUM: Story = {
  id: "plum",
  title: "Plum and the Runaway Hat",
  blurb: "The wind takes Plum's stripy hat on a big adventure, and it finds a new home.",
  pages: PAGES as StoryPageDef[],
};
