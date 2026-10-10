/**
 * "Plum and Her Shadow" (story 10, 2026-10-09): an original picture book for small children.
 * Plum meets a dark cat on the garden wall that copies everything she does: jump, stretch tall,
 * curl up small. A cloud hides the sun and the shadow is gone, until the sun comes back.
 * A first look at light and shadow. Join-in line: "Just like me!"
 */
import { GROUND, type Story, type StoryPageDef } from "./parts";
import { Bird, Cat, Cloud, Grass, SleepingCat, Sun } from "./parts";
import { Bounce, CatShadow, LoafShadow, Mirror, Wall } from "./more";

const LIKE = "“Just like me!” laughed Plum.";
const W0 = 170;
const W1 = 392;
const WallBack = () => (
  <g>
    {Wall({ x0: W0, x1: W1, h: 104 })}
    <path d={`M8 ${GROUND} H392`} />
  </g>
);

const PAGES: StoryPageDef[] = [
  {
    cover: true,
    text: ["Plum and", "Her Shadow"],
    art: (
      <g>
        {Sun({ x: 60, y: 34 })}
        {WallBack()}
        {CatShadow({ x: 290, k: 1.25 })}
        {Cat({ x: 170, k: 1.1, eyes: "happy" })}
      </g>
    ),
  },
  {
    text: ["The sun came up,", "bright and warm."],
    art: (
      <g>
        {Sun({ x: 80, y: 40, r: 15 })}
        {WallBack()}
        {Grass({ xs: [40, 120] })}
      </g>
    ),
  },
  {
    text: ["Plum saw someone", "on the wall."],
    art: (
      <g>
        {Sun({ x: 50, y: 30 })}
        {WallBack()}
        {CatShadow({ x: 290, k: 1.2 })}
        {Cat({ x: 130, k: 1.1, eyes: "wide" })}
      </g>
    ),
  },
  {
    text: ["“Hello! Who are you?”", "The dark cat said nothing."],
    art: (
      <g>
        {Sun({ x: 50, y: 30 })}
        {WallBack()}
        {CatShadow({ x: 290, k: 1.2 })}
        {Cat({ x: 160, k: 1.1, eyes: "open" })}
      </g>
    ),
  },
  {
    text: ["Plum jumped up high.", "The dark cat jumped too!"],
    refrain: LIKE,
    art: (
      <g>
        {Sun({ x: 50, y: 30 })}
        {WallBack()}
        {CatShadow({ x: 290, y: GROUND - 30, k: 1.2 })}
        {Cat({ x: 150, y: GROUND - 30, k: 1.05, eyes: "happy" })}
        {Bounce({ x: 150, y: GROUND - 8, w: 34 })}
      </g>
    ),
  },
  {
    text: ["Plum stretched up tall.", "The dark cat grew taller!"],
    refrain: LIKE,
    art: (
      <g>
        {Sun({ x: 50, y: 30 })}
        {WallBack()}
        {CatShadow({ x: 290, k: 1.2, sy: 1.3 })}
        {Cat({ x: 150, k: 1.15, eyes: "up" })}
      </g>
    ),
  },
  {
    text: ["Plum curled up small.", "So did the dark cat!"],
    refrain: LIKE,
    art: (
      <g>
        {Sun({ x: 50, y: 30 })}
        {WallBack()}
        {LoafShadow({ x: 300, k: 1.3 })}
        {SleepingCat({ x: 130, k: 1.15 })}
      </g>
    ),
  },
  {
    text: ["Then a cloud", "covered the sun…"],
    art: (
      <g>
        {Cloud({ x: 26, y: 50, s: 1.4 })}
        {WallBack()}
        {Cat({ x: 140, k: 1.1, eyes: "wide" })}
      </g>
    ),
  },
  {
    text: ["…and the dark cat was gone!", "“Where did you go?”"],
    art: (
      <g>
        {Cloud({ x: 26, y: 50, s: 1.4 })}
        {WallBack()}
        {Cat({ x: 250, k: 1.1, eyes: "down" })}
        {Bird({ x: 120, y: GROUND - 6, s: 0.9 })}
      </g>
    ),
  },
  {
    text: ["Little Bird whispered,", "“It's your shadow, Plum.", "It needs the sun.”"],
    art: (
      <g>
        {Sun({ x: 60, y: 34 })}
        {Cloud({ x: 110, y: 40, s: 1 })}
        <path d="M156 32 h10 M152 40 h16" />
        {WallBack()}
        {Cat({ x: 120, k: 1.1, eyes: "up" })}
        {Mirror(190, Bird({ x: 190, y: GROUND - 111, s: 0.95 }))}
      </g>
    ),
  },
  {
    text: ["Out came the sun,", "and back came her shadow!", "The End."],
    art: (
      <g>
        {Sun({ x: 50, y: 30 })}
        {WallBack()}
        {CatShadow({ x: 290, k: 1.2 })}
        {Cat({ x: 150, k: 1.1, eyes: "happy" })}
        {Bird({ x: 210, y: GROUND - 6, s: 0.9 })}
      </g>
    ),
  },
];

export const SHADOW: Story = {
  id: "shadow",
  title: "Plum and Her Shadow",
  blurb: "A dark cat on the wall copies everything Plum does, until a cloud hides the sun.",
  pages: PAGES,
};
