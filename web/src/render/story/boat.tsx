/**
 * "Plum's Little Boat" (story 11, 2026-10-09): an original picture book for small children.
 * Plum folds a paper boat and sets it on the pond. Little Bird and Frog hop aboard; it bobs past the
 * sleepy ducks, round the lily pads, and the wind brings it safely back to Plum.
 * Join-in line: "Sail, little boat, sail!"
 */
import { GROUND, type Story, type StoryPageDef } from "./parts";
import { Bird, Cat, Cloud, Duck, Grass, Sun, Wind, Zzz } from "./parts";
import { Frog, GroundGaps, LilyPad, PaperBoat, Ripples } from "./more";

const SAIL = "“Sail, little boat, sail!”";
const P0 = 150;
const P1 = 388;
const Pond = () => (
  <g>
    {GroundGaps({ gaps: [[P0, P1]] })}
    <path d={`M${P0} ${GROUND - 2} a${(P1 - P0) / 2} 10 0 0 1 ${P1 - P0} 0 a${(P1 - P0) / 2} 10 0 0 1 ${P0 - P1} 0 z`} fill="url(#dots)" />
  </g>
);
/** The boat with whoever is aboard: the bird on the bow, the frog at the stern. */
const Boat = ({ x, bird = false, frog = false, rot = 0 }: { x: number; bird?: boolean; frog?: boolean; rot?: number }) => (
  <g>
    {frog ? Frog({ x: x - 19, y: GROUND - 12, s: 0.8 }) : null}
    {bird ? Bird({ x: x + 19, y: GROUND - 19, s: 0.85 }) : null}
    {PaperBoat({ x, rot, s: 1.45 })}
  </g>
);

const PAGES: StoryPageDef[] = [
  {
    cover: true,
    text: ["Plum's", "Little Boat"],
    art: (
      <g>
        {Pond()}
        {Sun({ x: 352, y: 32 })}
        {Cat({ x: 90, k: 1.1, eyes: "happy" })}
        {Boat({ x: 260, bird: true, frog: true })}
        {Ripples({ x: 222 })}
      </g>
    ),
  },
  {
    text: ["Plum folded a piece of paper.", "Fold, fold, fold…", "a little boat!"],
    art: (
      <g>
        {Pond()}
        {Cat({ x: 100, k: 1.15, eyes: "down" })}
        {PaperBoat({ x: 160, y: GROUND, s: 1.2 })}
      </g>
    ),
  },
  {
    text: ["She set it on the pond.", "Off it went!"],
    refrain: SAIL,
    art: (
      <g>
        {Pond()}
        {Cat({ x: 90, k: 1.1, eyes: "happy" })}
        {Boat({ x: 200 })}
        {Ripples({ x: 166 })}
      </g>
    ),
  },
  {
    text: ["Little Bird hopped aboard.", "“Cheep! Hello, captain!”"],
    refrain: SAIL,
    art: (
      <g>
        {Pond()}
        {Cat({ x: 90, k: 1.1, eyes: "happy" })}
        {Boat({ x: 230, bird: true })}
        {Cloud({ x: 290, y: 40, s: 0.8 })}
      </g>
    ),
  },
  {
    text: ["Then Frog hopped", "aboard too. Boing!"],
    refrain: SAIL,
    art: (
      <g>
        {Pond()}
        {LilyPad({ x: 330, w: 34 })}
        {Cat({ x: 90, k: 1.05, eyes: "happy" })}
        {Boat({ x: 262, bird: true, frog: true })}
        <path d="M300 128 q-10 -14 -24 -6" strokeDasharray="3 4" />
      </g>
    ),
  },
  {
    text: ["The boat bobbed past", "the sleepy ducks."],
    art: (
      <g>
        {Pond()}
        {Duck({ x: 180, y: GROUND - 2, s: 0.95 })}
        {Duck({ x: 220, y: GROUND - 3, s: 0.95 })}
        {Zzz({ x: 196, y: 116 })}
        {Boat({ x: 320, bird: true, frog: true })}
        {Grass({ xs: [40, 100] })}
      </g>
    ),
  },
  {
    text: ["Whoosh! The wind", "gave it a push."],
    refrain: SAIL,
    art: (
      <g>
        {Pond()}
        {Wind({ x: 196, y: 70, s: 1 })}
        {Boat({ x: 300, bird: true, frog: true, rot: 6 })}
        {Ripples({ x: 262 })}
        {Grass({ xs: [40, 100] })}
      </g>
    ),
  },
  {
    text: ["Round the lily pads,", "round and round it went."],
    art: (
      <g>
        {Pond()}
        {LilyPad({ x: 200, w: 30 })}
        {LilyPad({ x: 344, w: 30 })}
        {Boat({ x: 272, bird: true, frog: true })}
        <path d="M232 128 q40 -22 80 0" strokeDasharray="3 4" />
        <path d="M312 128 l-6 -1 M312 128 l-2 -5" />
        {Grass({ xs: [40, 100] })}
      </g>
    ),
  },
  {
    text: ["The wind turned,", "and the boat sailed home", "to Plum."],
    art: (
      <g>
        {Pond()}
        {Cat({ x: 90, k: 1.1, eyes: "happy" })}
        {Boat({ x: 178, bird: true, frog: true })}
        {Ripples({ x: 216 })}
      </g>
    ),
  },
  {
    text: ["“What an adventure!”", "said Little Bird.", "“Ribbit!” said Frog."],
    art: (
      <g>
        {Pond()}
        {Cat({ x: 90, k: 1.1, eyes: "happy" })}
        {PaperBoat({ x: 196, s: 1.45 })}
        {Bird({ x: 146, y: GROUND - 6, s: 0.9 })}
        {LilyPad({ x: 262, w: 26 })}
        {Frog({ x: 262, y: GROUND - 2, s: 0.9 })}
      </g>
    ),
  },
  {
    text: ["Tomorrow, Plum will", "fold a bigger boat.", "The End."],
    art: (
      <g>
        {Pond()}
        {Sun({ x: 352, y: 32 })}
        {Cat({ x: 100, k: 1.15, eyes: "happy" })}
        {PaperBoat({ x: 172, y: GROUND, s: 1.1 })}
        {PaperBoat({ x: 270, s: 2.2 })}
      </g>
    ),
  },
];

export const BOAT: Story = {
  id: "boat",
  title: "Plum's Little Boat",
  blurb: "Plum folds a paper boat, and Little Bird and Frog sail it all the way round the pond.",
  pages: PAGES,
};
