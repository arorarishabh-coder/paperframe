/**
 * "Where Is Little Bird?" (story 7, 2026-10-09): an original picture book for small children.
 * Hide-and-seek as a trail of clues: a feather by the bush, tiny footprints by the pond, Frog
 * pointing up, a "cheep", and Little Bird up in the sunflower. Looking carefully, following clues. Join-in line: "Where are you, Little Bird?"
 */
import { GROUND, type Story, type StoryPageDef } from "./parts";
import { Bird, Cat, Flower, Grass, Ground, Note, Sun, Sunflower } from "./parts";
import { Bush, Feather, Footprints, Frog, GroundGaps, Heart, Mirror } from "./more";

const WHERE = "“Where are you, Little Bird?”";
const FLOWER = 300;

const PAGES: StoryPageDef[] = [
  {
    cover: true,
    text: ["Where Is", "Little Bird?"],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 360] })}
        {Sunflower({ x: FLOWER, h: 116, r: 17 })}
        {Bird({ x: FLOWER - 26, y: GROUND - 116 - 12, s: 0.8 })}
        {Bush({ x: 200, w: 70, h: 32 })}
        {Cat({ x: 110, k: 1.1, eyes: "open" })}
      </g>
    ),
  },
  {
    text: ["Plum and Little Bird", "played hide-and-seek."],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 360] })}
        {Sun({ x: 352, y: 32 })}
        {Cat({ x: 160, k: 1.1, eyes: "happy" })}
        {Bird({ x: 230, y: GROUND - 6, s: 1 })}
      </g>
    ),
  },
  {
    text: ["Plum closed her eyes.", "“One, two, three…", "ready or not!”"],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 360] })}
        {Cat({ x: 140, k: 1.15, eyes: "happy" })}
        {Bird({ x: 300, y: 60, s: 0.9 })}
        <path d="M276 56 q-10 4 -18 -2 M280 66 q-12 6 -22 2" />
      </g>
    ),
  },
  {
    text: ["By the bush, Plum found", "a clue: a little feather!"],
    refrain: WHERE,
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 370] })}
        {Bush({ x: 290, w: 90, h: 38 })}
        {Feather({ x: 214 })}
        {Cat({ x: 140, k: 1.1, eyes: "down" })}
      </g>
    ),
  },
  {
    text: ["By the pond, she found", "tiny, tiny footprints."],
    refrain: WHERE,
    art: (
      <g>
        {GroundGaps({ gaps: [[250, 384]] })}
        <path d={`M250 ${GROUND - 2} a67 9 0 0 1 134 0 a67 9 0 0 1 -134 0 z`} fill="url(#dots)" />
        {Footprints({ x0: 192, x1: 244, small: true })}
        {Cat({ x: 130, k: 1.1, eyes: "down" })}
      </g>
    ),
  },
  {
    text: ["Frog looked up, up, up.", "“Try looking high!”"],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 370] })}
        {Frog({ x: 250, s: 1.4 })}
        <path d="M268 112 q8 -16 4 -34 M266 84 l6 -7 l5 8" />
        {Cat({ x: 140, k: 1.1, eyes: "up" })}
      </g>
    ),
  },
  {
    text: ["Then Plum heard", "a little sound…", "“Cheep, cheep!”"],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 360] })}
        {Sunflower({ x: FLOWER, h: 116, r: 17 })}
        {Note({ x: FLOWER - 50, y: 40 })}
        {Note({ x: FLOWER - 30, y: 26 })}
        {Cat({ x: 140, k: 1.1, eyes: "up" })}
      </g>
    ),
  },
  {
    text: ["Up in the sunflower…", "there was Little Bird!"],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 360] })}
        {Sunflower({ x: FLOWER, h: 116, r: 17 })}
        {Bird({ x: FLOWER, y: GROUND - 116 - 30, s: 1 })}
        {Cat({ x: 150, k: 1.1, eyes: "up" })}
      </g>
    ),
  },
  {
    text: ["“Found you!”", "laughed Plum."],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 360] })}
        {Sunflower({ x: FLOWER, h: 116, r: 17 })}
        {Cat({ x: 170, k: 1.15, eyes: "happy" })}
        {Mirror(232, Bird({ x: 232, y: GROUND - 70, s: 1 }))}
        {Heart({ x: 206, y: 50, s: 1 })}
      </g>
    ),
  },
  {
    text: ["“Now it's my turn", "to hide!”", "The End."],
    art: (
      <g>
        {Ground()}
        {Grass({ xs: [40, 360] })}
        {Bird({ x: 90, y: GROUND - 6, s: 1 })}
        {Cat({ x: 250, k: 1, eyes: "happy" })}
        {Bush({ x: 236, w: 90, h: 36 })}
        {Flower({ x: 330 })}
        {Flower({ x: 346, solid: true })}
      </g>
    ),
  },
];

export const HIDE: Story = {
  id: "hide",
  title: "Where Is Little Bird?",
  blurb: "Hide-and-seek in the garden: a feather, tiny footprints, a cheep… Plum follows the clues to Little Bird.",
  pages: PAGES,
};
