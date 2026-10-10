/**
 * "Plum and the Big Puddle" (story 4, 2026-10-09): an original picture book for small children.
 * A rainy day turns into the best day: Plum, Little Bird and the ducks jump in a big puddle, then
 * the sun comes out and there's a rainbow. Join-in line: "Splish, splash, splosh!"
 */
import { GROUND, type Story, type StoryPageDef } from "./parts";
import { Bird, Cat, Cloud, Duck, Grass, Ground, Motion, RainCloud, Sun } from "./parts";
import { Bounce, GroundGaps, Puddle, Rain, Rainbow, Splash, Umbrella } from "./more";

const P = 230; // the puddle
const PW = 96;
const around = (): [number, number][] => [[P - PW / 2, P + PW / 2]];
const SPLASH = "Splish, splash, splosh!";

const PAGES: StoryPageDef[] = [
  {
    cover: true,
    text: ["Plum and the", "Big Puddle"],
    art: (
      <g>
        {GroundGaps({ gaps: around() })}
        {Puddle({ x: P, w: PW })}
        {RainCloud({ x: 40, y: 34, s: 0.9 })}
        {Rain({ x0: 20, x1: 380, y0: 20, y1: 80, n: 10 })}
        {Cat({ x: P - 6, y: GROUND - 34, k: 1, eyes: "happy" })}
        {Umbrella({ x: P + 30, y: 44, s: 0.9, rot: 14 })}
        {Splash({ x: P - 6, s: 1.1 })}
      </g>
    ),
  },
  {
    text: ["Pitter, patter,", "went the rain."],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 340] })}
        {RainCloud({ x: 70, y: 30, s: 1.1 })}
        {RainCloud({ x: 260, y: 24, s: 0.9 })}
        {Rain({ x0: 20, x1: 380, y0: 50, y1: 120, n: 14 })}
        {Cat({ x: 180, k: 1.1, eyes: "up" })}
      </g>
    ),
  },
  {
    text: ["Plum took her umbrella", "out to play."],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 350] })}
        {Rain({ x0: 20, x1: 380, y0: 16, y1: 70, n: 14 })}
        {Cat({ x: 170, k: 1.1, eyes: "happy" })}
        {Umbrella({ x: 196, y: 64, rot: 10 })}
      </g>
    ),
  },
  {
    text: ["She found a puddle.", "A big, round puddle!"],
    art: (
      <g>
        {GroundGaps({ gaps: around() })}
        {Puddle({ x: P, w: PW })}
        {Rain({ x0: 20, x1: 380, y0: 16, y1: 60, n: 10 })}
        {Cat({ x: 110, k: 1.1, eyes: "wide" })}
        {Umbrella({ x: 136, y: 64, rot: 10 })}
      </g>
    ),
  },
  {
    text: ["One, two, three… jump!"],
    refrain: `“${SPLASH}”`,
    art: (
      <g>
        {GroundGaps({ gaps: around() })}
        {Puddle({ x: P, w: PW })}
        {Cat({ x: P, y: GROUND - 42, k: 1.05, eyes: "happy" })}
        {Splash({ x: P, s: 1.2 })}
        {Umbrella({ x: 96, y: GROUND - 6, rot: -70, s: 0.8 })}
      </g>
    ),
  },
  {
    text: ["Little Bird hopped in too."],
    refrain: `“${SPLASH}”`,
    art: (
      <g>
        {GroundGaps({ gaps: around() })}
        {Puddle({ x: P, w: PW })}
        {Cat({ x: 120, k: 1.05, eyes: "happy" })}
        {Bird({ x: P + 10, y: GROUND - 22, s: 1 })}
        {Splash({ x: P + 10, s: 0.8 })}
        {Rain({ x0: 160, x1: 380, y0: 16, y1: 60, n: 8 })}
      </g>
    ),
  },
  {
    text: ["The ducks came waddling by.", "“Quack! Can we play too?”"],
    art: (
      <g>
        {GroundGaps({ gaps: around() })}
        {Puddle({ x: P, w: PW })}
        {Cat({ x: 110, k: 1.05, eyes: "open" })}
        {Bird({ x: 170, y: GROUND - 6, s: 0.9 })}
        {Duck({ x: 312, y: GROUND - 2, s: 1, flip: true })}
        {Duck({ x: 358, y: GROUND - 2, s: 1, flip: true })}
        {Motion({ x: 392, y: 132 })}
      </g>
    ),
  },
  {
    text: ["Everyone jumped together!"],
    refrain: `“${SPLASH}”`,
    art: (
      <g>
        {GroundGaps({ gaps: around() })}
        {Puddle({ x: P, w: PW })}
        {Cat({ x: P - 8, y: GROUND - 40, k: 1, eyes: "happy" })}
        {Bird({ x: P + 52, y: GROUND - 84, s: 0.9 })}
        {Duck({ x: P - 100, y: GROUND - 24, s: 0.95 })}
        {Duck({ x: P + 96, y: GROUND - 20, s: 0.95, flip: true })}
        {Splash({ x: P - 8, s: 1.5 })}
        {Bounce({ x: P - 100, y: GROUND - 8, w: 30 })}
        {Bounce({ x: P + 96, y: GROUND - 4, w: 30 })}
      </g>
    ),
  },
  {
    text: ["Then the rain stopped,", "and the sun peeked out."],
    art: (
      <g>
        {GroundGaps({ gaps: around() })}
        {Puddle({ x: P, w: PW })}
        {Sun({ x: 300, y: 40, r: 14 })}
        {Cloud({ x: 270, y: 52, s: 1.1 })}
        {Cat({ x: 120, k: 1.1, eyes: "up" })}
        {Bird({ x: 172, y: GROUND - 6, s: 0.9 })}
      </g>
    ),
  },
  {
    text: ["“Look!” said Plum.", "“A rainbow!”"],
    art: (
      <g>
        {GroundGaps({ gaps: around() })}
        {Rainbow({ x: 236, r: 104 })}
        {Puddle({ x: P, w: PW })}
        {Cloud({ x: 120, y: 64, s: 1 })}
        {Cloud({ x: 330, y: 60, s: 1 })}
        {Cat({ x: 80, k: 1.05, eyes: "up" })}
        {Duck({ x: 372, y: GROUND - 2, s: 0.9, flip: true })}
      </g>
    ),
  },
  {
    text: ["Rainy days are", "for puddle jumping.", "The End."],
    art: (
      <g>
        {GroundGaps({ gaps: around() })}
        {Puddle({ x: P, w: PW })}
        {Sun({ x: 352, y: 32 })}
        {Cat({ x: 140, k: 1.1, eyes: "happy" })}
        {Bird({ x: 196, y: GROUND - 6, s: 0.9 })}
        {Duck({ x: 300, y: GROUND - 2, s: 0.95, flip: true })}
        {Duck({ x: 350, y: GROUND - 2, s: 0.95, flip: true })}
        {Umbrella({ x: 64, y: GROUND - 6, rot: -70, s: 0.8 })}
      </g>
    ),
  },
];

export const PUDDLE: Story = {
  id: "puddle",
  title: "Plum and the Big Puddle",
  blurb: "A rainy day, a big round puddle, and a lot of happy jumping, until a rainbow comes out.",
  pages: PAGES,
};
