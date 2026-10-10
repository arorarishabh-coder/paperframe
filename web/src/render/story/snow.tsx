/**
 * "Plum's First Snow" (story 6, 2026-10-09): an original picture book for small children.
 * Plum wakes to snow, makes footprints with Little Bird, rolls a snowball into a snow-cat that looks
 * just like her, and gives it her own scarf. Join-in lines: "Pad, pad, pad!" and "Roll, roll, roll!"
 */
import { GROUND, type Story, type StoryPageDef } from "./parts";
import { Bird, Cat, Moon, Speck } from "./parts";
import { Footprints, Heart, Scarf, SnowCat, Snowfall, Snowflake, SnowGround } from "./more";

const PAD = "“Pad, pad, pad!” went her paws.";

const PAGES: StoryPageDef[] = [
  {
    cover: true,
    text: ["Plum's", "First Snow"],
    art: (
      <g>
        {SnowGround()}
        {Snowfall({ skip: [3, 4, 9, 11] })}
        {Cat({ x: 140, k: 1.1, eyes: "happy" })}
        {Scarf({ x: 140, k: 1.1 })}
        {SnowCat({ x: 250, k: 1, eyes: true })}
        {Bird({ x: 250, y: GROUND - 82, s: 0.8 })}
      </g>
    ),
  },
  {
    text: ["One morning, the world", "was soft and white."],
    art: (
      <g>
        {SnowGround()}
        {Snowfall({ skip: [11] })}
        {Cat({ x: 200, k: 1.1, eyes: "wide" })}
      </g>
    ),
  },
  {
    text: ["A snowflake landed", "on Plum's nose."],
    art: (
      <g>
        {SnowGround()}
        {Snowfall({ skip: [3, 4, 5, 10, 11] })}
        {Cat({ x: 200, k: 1.6, eyes: "down" })}
        {Snowflake({ x: 200, y: GROUND - 80, r: 5.5 })}
      </g>
    ),
  },
  {
    text: ["Plum went out to play."],
    refrain: PAD,
    art: (
      <g>
        {SnowGround()}
        {Snowfall({ skip: [9, 10, 11] })}
        {Footprints({ x0: 40, x1: 210 })}
        {Cat({ x: 260, k: 1.05, eyes: "happy" })}
        {Scarf({ x: 260, k: 1.05 })}
      </g>
    ),
  },
  {
    text: ["Little Bird made", "tiny footprints too."],
    refrain: "“Hop, hop, hop!”",
    art: (
      <g>
        {SnowGround()}
        {Snowfall({ skip: [9, 10, 11] })}
        {Footprints({ x0: 40, x1: 170 })}
        {Footprints({ x0: 200, x1: 300, small: true })}
        {Cat({ x: 110, k: 1, eyes: "down" })}
        {Scarf({ x: 110, k: 1 })}
        {Bird({ x: 322, y: GROUND - 6, s: 1 })}
      </g>
    ),
  },
  {
    text: ["Plum rolled a snowball.", "It grew bigger and bigger!"],
    refrain: "“Roll, roll, roll!”",
    art: (
      <g>
        {SnowGround()}
        {Snowfall({ skip: [4, 5, 6, 9, 10, 11] })}
        {Cat({ x: 120, k: 1.05, eyes: "happy" })}
        {Scarf({ x: 120, k: 1.05 })}
        {SnowCat({ x: 220, k: 1.1, ball: true })}
      </g>
    ),
  },
  {
    text: ["Then Plum made a snow-cat,", "just like Plum!"],
    art: (
      <g>
        {SnowGround()}
        {Snowfall({ skip: [9, 10, 11] })}
        {Cat({ x: 140, k: 1.1, eyes: "happy" })}
        {Scarf({ x: 140, k: 1.1 })}
        {SnowCat({ x: 260, k: 1.1 })}
      </g>
    ),
  },
  {
    text: ["Little Bird gave it", "two pebble eyes."],
    art: (
      <g>
        {SnowGround()}
        {Snowfall({ skip: [5, 6, 9, 10, 11] })}
        {Cat({ x: 130, k: 1.05, eyes: "happy" })}
        {Scarf({ x: 130, k: 1.05 })}
        {SnowCat({ x: 260, k: 1.1, eyes: true })}
        {Bird({ x: 300, y: GROUND - 84, s: 0.9 })}
      </g>
    ),
  },
  {
    text: ["Plum gave it her scarf.", "“Now you're cosy too!”"],
    art: (
      <g>
        {SnowGround()}
        {Snowfall({ skip: [5, 6, 9, 10, 11] })}
        {Cat({ x: 140, k: 1.1, eyes: "happy" })}
        {SnowCat({ x: 260, k: 1.1, eyes: true, scarf: true })}
        {Heart({ x: 200, y: 66, s: 1 })}
      </g>
    ),
  },
  {
    text: ["When the moon came up,", "the snow-cat kept watch."],
    art: (
      <g>
        {SnowGround()}
        {Moon({ x: 330, y: 38, r: 18 })}
        {Speck({ x: 60, y: 24 })}
        {Speck({ x: 150, y: 40 })}
        {Speck({ x: 236, y: 18 })}
        {SnowCat({ x: 200, k: 1.2, eyes: true, scarf: true })}
        {Footprints({ x0: 40, x1: 140 })}
      </g>
    ),
  },
  {
    text: ["“Goodnight, snow-cat.", "See you tomorrow!”", "The End."],
    art: (
      <g>
        {SnowGround()}
        {Moon({ x: 340, y: 36, r: 16 })}
        {Speck({ x: 80, y: 30 })}
        {Speck({ x: 200, y: 20 })}
        {Cat({ x: 130, k: 1.05, eyes: "happy" })}
        {Bird({ x: 182, y: GROUND - 6, s: 0.85 })}
        {SnowCat({ x: 268, k: 1.05, eyes: true, scarf: true })}
      </g>
    ),
  },
];

export const SNOW: Story = {
  id: "snow",
  title: "Plum's First Snow",
  blurb: "The world turns white. Plum makes footprints, rolls a snowball and builds a snow-cat just like her.",
  pages: PAGES,
};
