/**
 * "Plum and the Lost Duckling" (story 8, 2026-10-09): an original picture book for small children.
 * A tiny duckling can't find her mama; Plum helps her listen ("Ribbit!" and "Cheep!" are not Mama's
 * sound) until "Quack!" comes from across the pond, and there's a big wing hug. Helping, and a happy reunion (never scary: the
 * duckling is never alone on the page once Plum arrives). Join-in line: "Peep, peep!"
 */
import { GROUND, type Story, type StoryPageDef } from "./parts";
import { Bird, Cat, Duck, Grass, Sun } from "./parts";
import { Frog, GroundGaps, Heart, LilyPad, Reeds, Ripples } from "./more";

const PEEP = "“Peep, peep!”";
const P0 = 190;
const P1 = 384;
const Pond = () => (
  <g>
    {GroundGaps({ gaps: [[P0, P1]] })}
    <path d={`M${P0} ${GROUND - 2} a${(P1 - P0) / 2} 9 0 0 1 ${P1 - P0} 0 a${(P1 - P0) / 2} 9 0 0 1 ${P0 - P1} 0 z`} fill="url(#dots)" />
  </g>
);
const Duckling = ({ x, y = GROUND - 1, flip = false }: { x: number; y?: number; flip?: boolean }) => Duck({ x, y, s: 0.7, flip });

const PAGES: StoryPageDef[] = [
  {
    cover: true,
    text: ["Plum and the", "Lost Duckling"],
    art: (
      <g>
        {Pond()}
        {Reeds({ x: 176 })}
        {Cat({ x: 110, k: 1.1, eyes: "happy" })}
        {Duckling({ x: 158, y: GROUND - 1 })}
        {Duck({ x: 300, y: GROUND - 3, s: 1.15, flip: true })}
      </g>
    ),
  },
  {
    text: ["By the pond, Plum heard", "a tiny sound."],
    refrain: PEEP,
    art: (
      <g>
        {Pond()}
        {Reeds({ x: 200 })}
        {Reeds({ x: 226 })}
        {Cat({ x: 110, k: 1.1, eyes: "open" })}
        <path d="M244 104 q6 -4 10 0 M250 94 q6 -4 10 0" />
      </g>
    ),
  },
  {
    text: ["It was a little duckling,", "all on her own."],
    art: (
      <g>
        {Pond()}
        {Reeds({ x: 260 })}
        {Cat({ x: 110, k: 1.1, eyes: "down" })}
        {Duckling({ x: 214, flip: true })}
      </g>
    ),
  },
  {
    text: ["“I can't find my mama,”", "peeped the duckling."],
    art: (
      <g>
        {Pond()}
        {Reeds({ x: 300 })}
        {Cat({ x: 120, k: 1.15, eyes: "down" })}
        {Duckling({ x: 196, flip: true })}
      </g>
    ),
  },
  {
    text: ["“Don't worry,” said Plum.", "“I'll help you look.”"],
    art: (
      <g>
        {Pond()}
        {Sun({ x: 350, y: 32 })}
        {Cat({ x: 130, k: 1.15, eyes: "happy" })}
        {Duckling({ x: 196, flip: true })}
        {Heart({ x: 164, y: 58, s: 0.9 })}
      </g>
    ),
  },
  {
    text: ["“Ribbit!” said Frog.", "“That's not Mama's sound,”", "peeped the duckling."],
    art: (
      <g>
        {Pond()}
        {Cat({ x: 110, k: 1.05, eyes: "open" })}
        {Duckling({ x: 168, flip: true })}
        {LilyPad({ x: 270, w: 36 })}
        {Frog({ x: 270, y: GROUND - 2, s: 1.1 })}
      </g>
    ),
  },
  {
    text: ["“Cheep!” sang Little Bird.", "“Not Mama's sound either.”"],
    refrain: PEEP,
    art: (
      <g>
        {Pond()}
        {Reeds({ x: 290 })}
        {Cat({ x: 110, k: 1.05, eyes: "open" })}
        {Duckling({ x: 168, flip: true })}
        {Bird({ x: 290, y: GROUND - 58, s: 1 })}
      </g>
    ),
  },
  {
    text: ["Then, across the pond…", "“Quack! Quack!”", "“That's Mama's sound!”"],
    art: (
      <g>
        {Pond()}
        {Cat({ x: 100, k: 1.05, eyes: "wide" })}
        {Duckling({ x: 160, flip: true })}
        {Duck({ x: 340, y: GROUND - 3, s: 1.2, flip: true })}
        <path d="M300 112 q-6 -4 -10 0 M306 102 q-6 -4 -10 0" />
      </g>
    ),
  },
  {
    text: ["“Mama!” The duckling", "swam as fast as she could."],
    art: (
      <g>
        {Pond()}
        {Cat({ x: 100, k: 1.05, eyes: "happy" })}
        {Duckling({ x: 250 })}
        {Ripples({ x: 222 })}
        {Duck({ x: 340, y: GROUND - 3, s: 1.2, flip: true })}
      </g>
    ),
  },
  {
    text: ["Mama Duck gave her", "a big wing hug."],
    art: (
      <g>
        {Pond()}
        {Cat({ x: 110, k: 1.05, eyes: "happy" })}
        {Duck({ x: 300, y: GROUND - 3, s: 1.2, flip: true })}
        {Duckling({ x: 266 })}
        {Heart({ x: 284, y: 96, s: 1 })}
      </g>
    ),
  },
  {
    text: ["“Thank you, Plum!”", "Quack, peep, purr.", "The End."],
    art: (
      <g>
        {Pond()}
        {Grass({ xs: [40] })}
        {Sun({ x: 352, y: 32 })}
        {Cat({ x: 120, k: 1.1, eyes: "happy" })}
        {Duck({ x: 250, y: GROUND - 3, s: 1.1, flip: true })}
        {Duckling({ x: 294, flip: true })}
      </g>
    ),
  },
];

export const DUCKLING: Story = {
  id: "duckling",
  title: "Plum and the Lost Duckling",
  blurb: "A tiny duckling can't find her mama, so Plum helps her look all around the pond.",
  pages: PAGES,
};
