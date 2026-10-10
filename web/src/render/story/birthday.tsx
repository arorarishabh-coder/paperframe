/**
 * "Plum's Birthday Surprise" (story 9, 2026-10-09): an original picture book for small children.
 * On Plum's birthday her friends are busy whispering behind the fence: flags, balloons, a present
 * (Snail, very slowly) and a cake with three candles. Plum wonders where everyone is, then
 * "Surprise!" Friendship and anticipation. Join-in line: "Shh! It's a surprise!"
 */
import { GROUND, type Story, type StoryPageDef } from "./parts";
import { Bird, Cat, Duck, Fence, Grass, Ground, Snail, Sun } from "./parts";
import { Balloon, Bounce, Bunting, Cake, Heart, Mirror, Present } from "./more";

const SHH = "“Shh! It's a surprise!”";

const PAGES: StoryPageDef[] = [
  {
    cover: true,
    text: ["Plum's Birthday", "Surprise"],
    art: (
      <g>
        {Ground()}
        {Bunting({ x0: 20, x1: 380, y: 14, sag: 10 })}
        {Balloon({ x: 60, y: 60, solid: true, len: 70 })}
        {Balloon({ x: 340, y: 64, len: 66 })}
        {Cat({ x: 150, k: 1.1, eyes: "happy" })}
        {Cake({ x: 250, candles: 3 })}
      </g>
    ),
  },
  {
    text: ["Today was Plum's birthday.", "But where was everyone?"],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 360] })}
        {Sun({ x: 352, y: 32 })}
        {Cat({ x: 200, k: 1.15, eyes: "open" })}
      </g>
    ),
  },
  {
    text: ["Behind the fence,", "her friends were whispering."],
    refrain: SHH,
    art: (
      <g>
        {Bird({ x: 214, y: GROUND - 60, s: 1 })}
        {Duck({ x: 272, y: GROUND - 50, s: 1 })}
        {Duck({ x: 330, y: GROUND - 52, s: 1, flip: true })}
        <path d="M244 72 q4 -4 8 0 M300 70 q4 -4 8 0" />
        {Fence({ x0: 170, x1: 380 })}
        {Ground()}
        {Cat({ x: 80, k: 0.95, eyes: "down" })}
      </g>
    ),
  },
  {
    text: ["Little Bird hung up", "the flags."],
    refrain: SHH,
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 360] })}
        {Bunting({ x0: 30, x1: 300, y: 30, sag: 14 })}
        {Bird({ x: 316, y: 34, s: 1 })}
      </g>
    ),
  },
  {
    text: ["The ducks blew up", "the balloons."],
    refrain: SHH,
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 360] })}
        {Duck({ x: 150, y: GROUND - 2, s: 1.1 })}
        {Duck({ x: 270, y: GROUND - 2, s: 1.1, flip: true })}
        {Balloon({ x: 190, y: 54, solid: true, len: 56 })}
        {Balloon({ x: 214, y: 40, len: 70 })}
        {Balloon({ x: 236, y: 60, solid: true, len: 50 })}
      </g>
    ),
  },
  {
    text: ["Snail brought a present,", "very, very slowly."],
    refrain: SHH,
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 370] })}
        {Present({ x: 190, w: 30, h: 24 })}
        {Snail({ x: 240 })}
      </g>
    ),
  },
  {
    text: ["Plum looked everywhere.", "“Where is everyone?”"],
    art: (
      <g>
        {Ground()}
        {Fence({ x0: 220, x1: 380 })}
        {Cat({ x: 120, k: 1.1, eyes: "down" })}
        {Grass({ xs: [40, 180] })}
      </g>
    ),
  },
  {
    text: ["“SURPRISE!”"],
    art: (
      <g>
        {Ground()}
        {Bunting({ x0: 20, x1: 380, y: 14, sag: 10 })}
        {Cat({ x: 90, k: 1.1, eyes: "wide" })}
        {Bird({ x: 190, y: 70, s: 1 })}
        {Duck({ x: 250, y: GROUND - 22, s: 1, flip: true })}
        {Bounce({ x: 250, y: GROUND - 6 })}
        {Duck({ x: 320, y: GROUND - 18, s: 1, flip: true })}
        {Bounce({ x: 320, y: GROUND - 2 })}
        {Balloon({ x: 290, y: 56, solid: true, len: 50 })}
        {Balloon({ x: 360, y: 50, len: 60 })}
        {Snail({ x: 180 })}
      </g>
    ),
  },
  {
    text: ["A birthday cake,", "with three little candles!"],
    art: (
      <g>
        {Ground()}
        {Bunting({ x0: 20, x1: 380, y: 14, sag: 10 })}
        {Cat({ x: 120, k: 1.1, eyes: "happy" })}
        {Cake({ x: 230, candles: 3 })}
        {Mirror(300, Bird({ x: 300, y: GROUND - 6, s: 0.95 }))}
        {Present({ x: 350, w: 28, h: 22 })}
      </g>
    ),
  },
  {
    text: ["Plum made a wish,", "and blew. Whoosh!"],
    art: (
      <g>
        {Ground()}
        {Bunting({ x0: 20, x1: 380, y: 14, sag: 10 })}
        {Cat({ x: 150, k: 1.1, eyes: "happy" })}
        <path d="M186 104 h10 M188 112 h14 M186 120 h10" />
        {Cake({ x: 240, candles: 3, lit: false })}
      </g>
    ),
  },
  {
    text: ["The best birthday,", "with the best friends.", "The End."],
    art: (
      <g>
        {Ground()}
        {Bunting({ x0: 20, x1: 380, y: 14, sag: 10 })}
        {Balloon({ x: 40, y: 60, solid: true, len: 70 })}
        {Cat({ x: 110, k: 1.05, eyes: "happy" })}
        {Bird({ x: 170, y: GROUND - 6, s: 0.9 })}
        {Snail({ x: 214 })}
        {Duck({ x: 278, y: GROUND - 2, s: 0.95, flip: true })}
        {Duck({ x: 338, y: GROUND - 2, s: 0.95, flip: true })}
        {Heart({ x: 210, y: 66, s: 1.1 })}
      </g>
    ),
  },
];

export const BIRTHDAY: Story = {
  id: "birthday",
  title: "Plum's Birthday Surprise",
  blurb: "It's Plum's birthday, but where is everyone? Her friends are busy with a surprise.",
  pages: PAGES,
};
