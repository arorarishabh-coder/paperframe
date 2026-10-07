import type { ReactNode } from "react";

/**
 * "Plum and the Runaway Hat" (story experiment, 2026-10-06): an original picture book for small
 * children, drawn for the 800×480 1-bit panel in the weather cat's outline language. Plum chases her
 * stripy hat on a windy day and gives it to a little bird as a nest. Original text and art.
 * Everything inside the art is plain SVG (functions, not components): satori's rule for <svg>.
 */
const INK = "#000";
const PAPER = "#fff";
export const STORY_VB = { w: 400, h: 170 };
const GROUND = 160;
const SW = 1.35; // ≈ 2.7 px strokes on the panel

// ---------------------------------------------------------------- the cat (same shapes as the weather cat)
type Eyes = "open" | "up" | "wide" | "happy";
function Cat({ x, y = GROUND, k = 1, eyes = "open", hat = false, leaf = false, flip = false }: { x: number; y?: number; k?: number; eyes?: Eyes; hat?: boolean; leaf?: boolean; flip?: boolean }) {
  // Drawn in the weather cat's 120×105 box (feet at y 97, centre x 60), placed so its feet stand at (x, y).
  const t = `translate(${x} ${y}) scale(${flip ? -k : k} ${k}) translate(-60 -97)`;
  return (
    <g transform={t} strokeWidth={SW / k}>
      <path d="M80 92 C96 94 104 84 99 72 C96 66 90 68 92 73" />
      <path d="M46 61 C38 72 36 86 40 97 L80 97 C84 86 82 72 74 61" fill={PAPER} />
      <path d="M48 97 C48 92 56 92 56 97 M64 97 C64 92 72 92 72 97" />
      {hat ? null : <path d="M45 38 L47 19 L58 31 M62 31 L73 19 L75 38" />}
      <circle cx="60" cy="46" r="17" fill={PAPER} />
      {eyes === "open" ? (
        <g fill={INK} stroke="none">
          <circle cx="53" cy="45" r="2.4" />
          <circle cx="67" cy="45" r="2.4" />
        </g>
      ) : eyes === "up" ? (
        <g fill={INK} stroke="none">
          <circle cx="54" cy="42" r="2.4" />
          <circle cx="68" cy="42" r="2.4" />
        </g>
      ) : eyes === "wide" ? (
        <g>
          <circle cx="53" cy="44" r="3.8" fill={PAPER} />
          <circle cx="67" cy="44" r="3.8" fill={PAPER} />
          <circle cx="53" cy="44" r="1.4" fill={INK} stroke="none" />
          <circle cx="67" cy="44" r="1.4" fill={INK} stroke="none" />
        </g>
      ) : (
        <path d="M49 46 Q53 42 57 46 M63 46 Q67 42 71 46" />
      )}
      <path d="M58.5 50 L61.5 50 L60 52 Z" fill={INK} />
      <path d={eyes === "wide" ? "M58 55 a2 2 0 0 0 4 0 a2 2 0 0 0 -4 0" : "M60 52 Q57 55 55 53 M60 52 Q63 55 65 53"} />
      <path d="M48 51 L36 49 M48 54 L37 56 M72 51 L84 49 M72 54 L83 56" />
      {hat ? HatShape() : null}
      {leaf ? <g transform="rotate(-12 60 28)">{LeafShape(60, 27, 1.05)}</g> : null}
    </g>
  );
}

/** The stripy hat in cat units, sitting on the head (base centre at 60,40). */
function HatShape() {
  return (
    <g>
      <path d="M42 40 Q60 10 78 40 Z" fill={PAPER} />
      <path d="M46.9 33 H73.1 M55.4 26 H64.6" strokeWidth={4.2} />
      <rect x="40.5" y="37" width="39" height="6.5" rx="2" fill={INK} />
      <circle cx="60" cy="20.5" r="4.2" fill={INK} />
    </g>
  );
}
/** The hat upside down as a nest: no pompom, just the bowl, its stripes and the brim. */
function NestShape() {
  return (
    <g>
      <path d="M42 40 Q60 70 78 40 Z" fill={PAPER} />
      <path d="M46.9 47 H73.1 M55.4 54 H64.6" strokeWidth={4.2} />
      <rect x="40.5" y="36.5" width="39" height="6.5" rx="2" fill={INK} />
    </g>
  );
}

/** The hat on its own, anywhere: (x, y) is the middle of its brim. */
function Hat({ x, y, k = 1, rot = 0 }: { x: number; y: number; k?: number; rot?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${k}) translate(-60 -40)`} strokeWidth={SW / k}>
      {HatShape()}
    </g>
  );
}

function LeafShape(cx: number, cy: number, k = 1) {
  const p = (dx: number, dy: number) => `${cx + dx * k} ${cy + dy * k}`;
  return (
    <g>
      <path d={`M${p(-17, 4)} Q${p(-4, -14)} ${p(17, -4)} Q${p(4, 14)} ${p(-17, 4)} Z`} fill="url(#hatch)" />
      <path d={`M${p(-20, 6)} L${p(14, -3)}`} />
    </g>
  );
}

// ---------------------------------------------------------------- the world
const Wind = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => (
  <path d={`M${x} ${y} h${30 * s} a${7 * s} ${7 * s} 0 1 0 ${-7 * s} ${-7 * s} M${x - 12 * s} ${y + 12 * s} h${48 * s} a${6 * s} ${6 * s} 0 1 1 ${-6 * s} ${6 * s} M${x + 6 * s} ${y + 24 * s} h${22 * s}`} />
);
const Ground = () => <path d={`M8 ${GROUND} H392`} />;
const Grass = ({ xs }: { xs: number[] }) => <path d={xs.map((x) => `M${x} ${GROUND} l-3 -7 M${x + 4} ${GROUND} l0 -9 M${x + 8} ${GROUND} l3 -7`).join(" ")} />;
const Motion = ({ x, y }: { x: number; y: number }) => <path d={`M${x} ${y} h-18 M${x - 4} ${y + 9} h-24 M${x} ${y + 18} h-16`} />;

function Fence({ x0, x1 }: { x0: number; x1: number }) {
  const posts: ReactNode[] = [];
  for (let x = x0; x <= x1 - 14; x += 22) posts.push(<path key={x} d={`M${x} ${GROUND} V${GROUND - 54} l7 -9 l7 9 V${GROUND} Z`} fill={PAPER} />);
  return (
    <g>
      <path d={`M${x0 - 6} ${GROUND - 40} H${x1 + 4} M${x0 - 6} ${GROUND - 16} H${x1 + 4}`} strokeWidth={SW * 2.2} />
      {posts}
    </g>
  );
}

function Duck({ x, y, s = 1, flip = false }: { x: number; y: number; s?: number; flip?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`} strokeWidth={SW / s}>
      <path d="M-16 0 Q-18 -12 -4 -12 L6 -12 Q8 -22 15 -22 Q23 -22 22 -13 Q21 -8 14 -7 Q18 0 12 2 L-10 2 Q-16 2 -16 0 Z" fill={PAPER} />
      <path d="M22 -15 L30 -13 L22 -10 Z" fill={INK} />
      <circle cx="16" cy="-16" r="1.6" fill={INK} stroke="none" />
      <path d="M-6 -6 Q0 -2 6 -6" />
      <path d="M-7 -4 Q-4 4 2 -2" />
    </g>
  );
}

function Tree({ x }: { x: number }) {
  return (
    <g>
      <path d={`M${x - 12} ${GROUND} C${x - 8} ${GROUND - 40} ${x - 10} ${GROUND - 70} ${x - 4} ${GROUND - 92} M${x + 12} ${GROUND} C${x + 8} ${GROUND - 40} ${x + 10} ${GROUND - 70} ${x + 4} ${GROUND - 92}`} />
      <path d={`M${x + 6} ${GROUND - 84} L${x + 52} ${GROUND - 104}`} strokeWidth={SW * 2.2} />
      <path
        d={`M${x - 70} ${GROUND - 88} a28 28 0 0 1 20 -44 a32 32 0 0 1 52 -14 a30 30 0 0 1 50 16 a26 26 0 0 1 14 42 a24 24 0 0 1 -32 18 h-80 a24 24 0 0 1 -24 -18 z`}
        fill="url(#dots)"
      />
      {[
        [-48, -112],
        [-20, -134],
        [18, -126],
        [44, -102],
        [-6, -96],
        [58, -128],
      ].map(([dx, dy], i) => (
        <g key={i}>
          <circle cx={x + dx} cy={GROUND + dy} r="6" fill={INK} />
          <path d={`M${x + dx} ${GROUND + dy - 6} q2 -5 6 -5`} />
        </g>
      ))}
    </g>
  );
}

function Bird({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} strokeWidth={SW / s}>
      <path d="M-12 2 Q-12 -14 2 -14 Q12 -14 12 -4 Q12 6 0 6 Q-8 6 -12 2 Z" fill={PAPER} />
      <path d="M-6 -4 Q0 -8 4 -2 Q-2 2 -6 -4 Z" fill={INK} />
      <path d="M12 -7 L18 -5 L12 -3 Z" fill={INK} />
      <circle cx="6" cy="-8" r="1.5" fill={INK} stroke="none" />
      <path d="M-12 0 L-19 -4 M-12 2 L-19 2" />
    </g>
  );
}

/** A small smiling sun: friendly, never harsh. */
const Sun = ({ x, y, r = 11 }: { x: number; y: number; r?: number }) => (
  <g>
    <circle cx={x} cy={y} r={r} fill={PAPER} />
    <path d={[0, 45, 90, 135, 180, 225, 270, 315].map((a) => { const c = Math.cos((a * Math.PI) / 180), d = Math.sin((a * Math.PI) / 180); return `M${(x + c * (r + 4)).toFixed(1)} ${(y + d * (r + 4)).toFixed(1)} L${(x + c * (r + 9)).toFixed(1)} ${(y + d * (r + 9)).toFixed(1)}`; }).join(" ")} />
    <path d={`M${x - 4} ${y - 2} q1.5 -2 3 0 M${x + 1} ${y - 2} q1.5 -2 3 0 M${x - 4} ${y + 3} q4 4 8 0`} />
  </g>
);
const Cloud = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => (
  <path d={`M${x} ${y} h${40 * s} a${8 * s} ${8 * s} 0 0 0 -${4 * s} -${14 * s} a${11 * s} ${11 * s} 0 0 0 -${20 * s} -${4 * s} a${9 * s} ${9 * s} 0 0 0 -${16 * s} ${18 * s} z`} fill={PAPER} />
);
/** A little five-petal flower on the ground. */
const Flower = ({ x, solid = false }: { x: number; solid?: boolean }) => (
  <g>
    <path d={`M${x} ${GROUND} V${GROUND - 13} M${x} ${GROUND - 5} q5 -1 7 -6`} />
    {[0, 72, 144, 216, 288].map((a) => (
      <circle key={a} cx={(x + Math.cos(((a - 90) * Math.PI) / 180) * 4).toFixed(1)} cy={(GROUND - 17 + Math.sin(((a - 90) * Math.PI) / 180) * 4).toFixed(1)} r="2.8" fill={solid ? INK : PAPER} />
    ))}
    <circle cx={x} cy={GROUND - 17} r="1.6" fill={solid ? PAPER : INK} />
  </g>
);

const Note = ({ x, y }: { x: number; y: number }) => <path d={`M${x} ${y} v-12 l8 -3 v12 M${x} ${y} a3 2.4 0 1 1 -0.1 0 M${x + 8} ${y - 3} a3 2.4 0 1 1 -0.1 0`} />;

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


export type StoryPageDef = { art: ReactNode; text: string[]; refrain?: string; cover?: boolean };
export const PLUM = { id: "plum", title: "Plum and the Runaway Hat", pages: PAGES as StoryPageDef[] };
export const STORY_SW = SW;
