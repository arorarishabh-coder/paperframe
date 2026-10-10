/**
 * "Plum Shares Her Apples" (story 5, 2026-10-09): an original picture book for small children.
 * Five apples fall from Plum's tree; she gives one to each friend who comes by (Little Bird, Snail,
 * two ducks) and keeps the last, and they all have a picnic. Sharing and counting down from five.
 * Join-in line: "One for you!"
 */
import { GROUND, type Story, type StoryPageDef } from "./parts";
import { Bird, Cat, Duck, Grass, Ground, Snail, Sun, Tree } from "./parts";
import { Apple, Basket, Cloth, Heart, Mirror } from "./more";

const ONE = "“One for you!” said Plum.";

const PAGES: StoryPageDef[] = [
  {
    cover: true,
    text: ["Plum Shares", "Her Apples"],
    art: (
      <g>
        {Ground()}
        {Tree({ x: 270 })}
        {Cat({ x: 130, k: 1.1, eyes: "happy" })}
        {Basket({ x: 196, apples: 5, s: 1.25 })}
        {Bird({ x: 70, y: 90, s: 0.85 })}
      </g>
    ),
  },
  {
    text: ["Plum's apple tree", "was full of apples."],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 360] })}
        {Tree({ x: 240 })}
        {Cat({ x: 100, k: 1.1, eyes: "up" })}
      </g>
    ),
  },
  {
    text: ["Thump! Thump! Thump!", "Down came five apples."],
    art: (
      <g>
        {Ground()}
        {Tree({ x: 240 })}
        {Cat({ x: 96, k: 1.05, eyes: "wide" })}
        {[150, 178, 206, 292, 326].map((x, i) => (
          <g key={x}>
            {Apple({ x, y: GROUND - 5 - (i % 2) * 22 })}
            {i % 2 ? <path d={`M${x} ${GROUND - 40} v-8 M${x - 6} ${GROUND - 38} v-6 M${x + 6} ${GROUND - 38} v-6`} /> : <path d={`M${x - 9} ${GROUND - 4} l-4 -3 M${x + 9} ${GROUND - 4} l4 -3`} />}
          </g>
        ))}
      </g>
    ),
  },
  {
    text: ["One, two, three, four, five.", "Plum put them in her basket."],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 360] })}
        {Sun({ x: 352, y: 32 })}
        {Cat({ x: 160, k: 1.1, eyes: "happy" })}
        {Basket({ x: 240, apples: 5, s: 1.4 })}
      </g>
    ),
  },
  {
    text: ["Along came Little Bird."],
    refrain: ONE,
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 360] })}
        {Cat({ x: 120, k: 1.05, eyes: "happy" })}
        {Basket({ x: 182, apples: 4, s: 1.2 })}
        {Mirror(260, Bird({ x: 260, y: GROUND - 6, s: 1 }))}
        {Apple({ x: 232 })}
      </g>
    ),
  },
  {
    text: ["Along came Snail,", "slow and smiley."],
    refrain: ONE,
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 370] })}
        {Cat({ x: 120, k: 1.05, eyes: "happy" })}
        {Basket({ x: 182, apples: 3, s: 1.2 })}
        {Mirror(290, Snail({ x: 290 }))}
        {Apple({ x: 250 })}
      </g>
    ),
  },
  {
    text: ["Along came two ducks."],
    refrain: "“One for you, and one for you!”",
    art: (
      <g>
        {Ground()}
        {Cat({ x: 100, k: 1.05, eyes: "happy" })}
        {Basket({ x: 162, apples: 1, s: 1.2 })}
        {Apple({ x: 226 })}
        {Duck({ x: 262, y: GROUND - 2, s: 1, flip: true })}
        {Apple({ x: 306 })}
        {Duck({ x: 344, y: GROUND - 2, s: 1, flip: true })}
      </g>
    ),
  },
  {
    text: ["Plum peeked in her basket.", "Just one apple left,", "one for Plum!"],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 360] })}
        {Cat({ x: 170, k: 1.15, eyes: "down" })}
        {Basket({ x: 240, apples: 1, s: 1.4 })}
      </g>
    ),
  },
  {
    text: ["“Thank you, Plum!”", "said all her friends."],
    art: (
      <g>
        {Ground()}
        {Cat({ x: 90, k: 1.05, eyes: "happy" })}
        {Bird({ x: 160, y: GROUND - 6, s: 0.95 })}
        {Snail({ x: 214 })}
        {Duck({ x: 290, y: GROUND - 2, s: 0.95, flip: true })}
        {Duck({ x: 350, y: GROUND - 2, s: 0.95, flip: true })}
        {Heart({ x: 200, y: 60, s: 1.1 })}
      </g>
    ),
  },
  {
    text: ["They all sat down", "for an apple picnic."],
    art: (
      <g>
        {Ground()}
        {Cloth({ x0: 50, x1: 390 })}
        {Cat({ x: 96, y: GROUND - 4, k: 1, eyes: "happy" })}
        {Apple({ x: 136, y: GROUND - 11 })}
        {Bird({ x: 164, y: GROUND - 10, s: 0.9 })}
        {Apple({ x: 186, y: GROUND - 11 })}
        {Mirror(214, Snail({ x: 214 }))}
        {Apple({ x: 236, y: GROUND - 11 })}
        {Duck({ x: 270, y: GROUND - 6, s: 0.9, flip: true })}
        {Apple({ x: 304, y: GROUND - 11 })}
        {Duck({ x: 338, y: GROUND - 6, s: 0.9, flip: true })}
        {Apple({ x: 372, y: GROUND - 11 })}
        {Sun({ x: 352, y: 32 })}
      </g>
    ),
  },
  {
    text: ["Apples taste best", "when you share them.", "The End."],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 360] })}
        {Tree({ x: 270 })}
        {Cat({ x: 120, k: 1.1, eyes: "happy" })}
        {Apple({ x: 170 })}
        {Bird({ x: 206, y: GROUND - 6, s: 0.9 })}
      </g>
    ),
  },
];

export const APPLES: Story = {
  id: "apples",
  title: "Plum Shares Her Apples",
  blurb: "Five apples fall from Plum's tree, and every friend who comes by gets one. Counting down from five.",
  pages: PAGES,
};
