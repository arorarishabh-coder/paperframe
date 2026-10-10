/**
 * "Plum at the Seaside" (story 13, 2026-10-09): an original picture book for small children.
 * Plum and Little Bird visit the sea: waves in and out, a shell that whispers, a sandcastle with a
 * flag, a friendly crab. A wave washes the castle away, so they build another, bigger one together.
 * Trying again. Join-in line: "Shhh, shhh, said the sea."
 */
import { GROUND, type Story, type StoryPageDef } from "./parts";
import { Bird, Cat, Motion, Mound, Sun } from "./parts";
import { BigWave, Bucket, Crab, Gulls, Mirror, Sandcastle, Sea, Shell } from "./more";

const SHHH = "“Shhh, shhh,” said the sea.";
const Beach = () => (
  <g>
    {Sea({})}
    <path d={`M8 ${GROUND} H392`} />
  </g>
);

const PAGES: StoryPageDef[] = [
  {
    cover: true,
    text: ["Plum at", "the Seaside"],
    art: (
      <g>
        {Sun({ x: 60, y: 40 })}
        {Gulls({ x: 280, y: 40 })}
        {Beach()}
        {Cat({ x: 150, k: 1.1, eyes: "happy" })}
        {Sandcastle({ x: 260, s: 1.1 })}
        {Bird({ x: 260, y: GROUND - 76, s: 0.8 })}
        {Shell({ x: 330 })}
      </g>
    ),
  },
  {
    text: ["Plum and Little Bird", "went to the seaside."],
    art: (
      <g>
        {Sun({ x: 340, y: 40 })}
        {Gulls({ x: 200, y: 50 })}
        {Beach()}
        {Cat({ x: 150, k: 1.1, eyes: "wide" })}
        {Bird({ x: 210, y: GROUND - 6, s: 1 })}
        {Bucket({ x: 270 })}
      </g>
    ),
  },
  {
    text: ["The waves rolled in,", "and the waves rolled out."],
    refrain: SHHH,
    art: (
      <g>
        {Sun({ x: 340, y: 40 })}
        {Beach()}
        <path d="M120 146 q20 -6 40 0 M220 148 q20 -6 40 0" />
        {Cat({ x: 80, k: 1, eyes: "happy" })}
      </g>
    ),
  },
  {
    text: ["Plum found a shell.", "She held it to her ear."],
    refrain: SHHH,
    art: (
      <g>
        {Beach()}
        {Cat({ x: 190, k: 1.3, eyes: "happy" })}
        {Shell({ x: 222, y: GROUND - 70, s: 1.3 })}
        <path d="M246 72 q6 -4 10 0 M250 62 q6 -4 10 0" />
      </g>
    ),
  },
  {
    text: ["Pat, pat, pat. Plum built", "a sandcastle, with a flag!"],
    art: (
      <g>
        {Beach()}
        {Sun({ x: 352, y: 32 })}
        {Cat({ x: 120, k: 1.05, eyes: "happy" })}
        {Sandcastle({ x: 240, s: 1.2 })}
        {Bucket({ x: 310 })}
      </g>
    ),
  },
  {
    text: ["Along came Crab, sideways.", "“What a lovely castle!”"],
    art: (
      <g>
        {Beach()}
        {Cat({ x: 100, k: 1.05, eyes: "happy" })}
        {Sandcastle({ x: 220, s: 1.2 })}
        {Crab({ x: 310, s: 1.1 })}
        <path d={`M334 ${GROUND - 8} h12 M338 ${GROUND - 16} h10`} />
      </g>
    ),
  },
  {
    text: ["Then a big wave came…", "Whoosh!"],
    art: (
      <g>
        {Sea({})}
        {BigWave({ x: 300 })}
        <path d={`M8 ${GROUND} H392`} />
        {Sandcastle({ x: 230, s: 1.2 })}
        {Cat({ x: 100, k: 1.05, eyes: "wide" })}
        {Crab({ x: 170, s: 1 })}
      </g>
    ),
  },
  {
    text: ["The castle was gone!", "Just a smooth, wet hill."],
    art: (
      <g>
        {Beach()}
        {Mound({ x: 230, w: 56, h: 9 })}
        {Cat({ x: 120, k: 1.1, eyes: "down" })}
        {Crab({ x: 300, s: 1 })}
      </g>
    ),
  },
  {
    text: ["“Let's build another,”", "said Crab.", "“A bigger one!”"],
    art: (
      <g>
        {Beach()}
        {Mound({ x: 230, w: 56, h: 9 })}
        {Cat({ x: 120, k: 1.1, eyes: "happy" })}
        {Crab({ x: 290, s: 1.1 })}
        {Mirror(340, Bird({ x: 340, y: GROUND - 6, s: 0.95 }))}
      </g>
    ),
  },
  {
    text: ["Plum, Crab and Little Bird", "built the biggest castle yet!"],
    art: (
      <g>
        {Beach()}
        {Sun({ x: 352, y: 32 })}
        {Cat({ x: 100, k: 1.05, eyes: "happy" })}
        {Sandcastle({ x: 214, s: 1.55 })}
        {Bird({ x: 214, y: GROUND - 102, s: 0.9 })}
        {Crab({ x: 300, s: 1 })}
        {Bucket({ x: 344 })}
      </g>
    ),
  },
  {
    text: ["Goodbye, sea!", "“Shhh, shhh,” it whispered.", "The End."],
    art: (
      <g>
        {Sun({ x: 352, y: 50, r: 13 })}
        {Gulls({ x: 200, y: 40 })}
        {Beach()}
        {Cat({ x: 120, k: 1.05, eyes: "happy" })}
        {Bird({ x: 170, y: GROUND - 6, s: 0.9 })}
        {Motion({ x: 84, y: 120 })}
        {Shell({ x: 300 })}
      </g>
    ),
  },
];

export const SEASIDE: Story = {
  id: "seaside",
  title: "Plum at the Seaside",
  blurb: "Waves, a whispering shell, a sandcastle and a friendly crab, and when a wave takes the castle, they build a bigger one.",
  pages: PAGES,
};
