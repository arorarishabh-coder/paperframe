import type { ReactNode } from "react";

/**
 * Story parts (2026-10-06): Plum, Little Bird and the world they live in, shared by every story.
 * One drawing language with the weather cat: 1-bit outlines with round caps, solid black and dot or
 * hatch textures for "colour". Everything is plain SVG made by functions (satori: no components
 * inside <svg>). The art is drawn in a 400×170 world, 2 px per unit; the ground is at y 160.
 */
export const INK = "#000";
export const PAPER = "#fff";
export const STORY_VB = { w: 400, h: 170 };
export const GROUND = 160;
export const SW = 1.35; // ≈ 2.7 px strokes on the panel
export const STORY_SW = SW;
/** Bump after any change to story art or layout: kept frame pages are redrawn, phone copies refetched. */
export const STORY_ART_VERSION = "a2";

export type StoryPageDef = { art: ReactNode; text: string[]; refrain?: string; cover?: boolean };
export type Story = { id: string; title: string; blurb: string; pages: StoryPageDef[] };

// ---------------------------------------------------------------- the cat (same shapes as the weather cat)
export type Eyes = "open" | "up" | "down" | "wide" | "happy";
export function Cat({ x, y = GROUND, k = 1, eyes = "open", hat = false, leaf = false, flip = false }: { x: number; y?: number; k?: number; eyes?: Eyes; hat?: boolean; leaf?: boolean; flip?: boolean }) {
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
      ) : eyes === "down" ? (
        <g fill={INK} stroke="none">
          <circle cx="52" cy="48" r="2.4" />
          <circle cx="66" cy="48" r="2.4" />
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
export function HatShape() {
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
export function NestShape() {
  return (
    <g>
      <path d="M42 40 Q60 70 78 40 Z" fill={PAPER} />
      <path d="M46.9 47 H73.1 M55.4 54 H64.6" strokeWidth={4.2} />
      <rect x="40.5" y="36.5" width="39" height="6.5" rx="2" fill={INK} />
    </g>
  );
}

/** The hat on its own, anywhere: (x, y) is the middle of its brim. */
export function Hat({ x, y, k = 1, rot = 0 }: { x: number; y: number; k?: number; rot?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${k}) translate(-60 -40)`} strokeWidth={SW / k}>
      {HatShape()}
    </g>
  );
}

export function LeafShape(cx: number, cy: number, k = 1) {
  const p = (dx: number, dy: number) => `${cx + dx * k} ${cy + dy * k}`;
  return (
    <g>
      <path d={`M${p(-17, 4)} Q${p(-4, -14)} ${p(17, -4)} Q${p(4, 14)} ${p(-17, 4)} Z`} fill="url(#hatch)" />
      <path d={`M${p(-20, 6)} L${p(14, -3)}`} />
    </g>
  );
}

// ---------------------------------------------------------------- the world
export const Wind = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => (
  <path d={`M${x} ${y} h${30 * s} a${7 * s} ${7 * s} 0 1 0 ${-7 * s} ${-7 * s} M${x - 12 * s} ${y + 12 * s} h${48 * s} a${6 * s} ${6 * s} 0 1 1 ${-6 * s} ${6 * s} M${x + 6 * s} ${y + 24 * s} h${22 * s}`} />
);
export const Ground = () => <path d={`M8 ${GROUND} H392`} />;
export const Grass = ({ xs }: { xs: number[] }) => <path d={xs.map((x) => `M${x} ${GROUND} l-3 -7 M${x + 4} ${GROUND} l0 -9 M${x + 8} ${GROUND} l3 -7`).join(" ")} />;
export const Motion = ({ x, y }: { x: number; y: number }) => <path d={`M${x} ${y} h-18 M${x - 4} ${y + 9} h-24 M${x} ${y + 18} h-16`} />;

export function Fence({ x0, x1 }: { x0: number; x1: number }) {
  const posts: ReactNode[] = [];
  for (let x = x0; x <= x1 - 14; x += 22) posts.push(<path key={x} d={`M${x} ${GROUND} V${GROUND - 54} l7 -9 l7 9 V${GROUND} Z`} fill={PAPER} />);
  return (
    <g>
      <path d={`M${x0 - 6} ${GROUND - 40} H${x1 + 4} M${x0 - 6} ${GROUND - 16} H${x1 + 4}`} strokeWidth={SW * 2.2} />
      {posts}
    </g>
  );
}

export function Duck({ x, y, s = 1, flip = false }: { x: number; y: number; s?: number; flip?: boolean }) {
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

export function Tree({ x }: { x: number }) {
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

export function Bird({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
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
export const Sun = ({ x, y, r = 11 }: { x: number; y: number; r?: number }) => (
  <g>
    <circle cx={x} cy={y} r={r} fill={PAPER} />
    <path d={[0, 45, 90, 135, 180, 225, 270, 315].map((a) => { const c = Math.cos((a * Math.PI) / 180), d = Math.sin((a * Math.PI) / 180); return `M${(x + c * (r + 4)).toFixed(1)} ${(y + d * (r + 4)).toFixed(1)} L${(x + c * (r + 9)).toFixed(1)} ${(y + d * (r + 9)).toFixed(1)}`; }).join(" ")} />
    <path d={`M${x - 4} ${y - 2} q1.5 -2 3 0 M${x + 1} ${y - 2} q1.5 -2 3 0 M${x - 4} ${y + 3} q4 4 8 0`} />
  </g>
);
export const Cloud = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => (
  <path d={`M${x} ${y} h${40 * s} a${8 * s} ${8 * s} 0 0 0 -${4 * s} -${14 * s} a${11 * s} ${11 * s} 0 0 0 -${20 * s} -${4 * s} a${9 * s} ${9 * s} 0 0 0 -${16 * s} ${18 * s} z`} fill={PAPER} />
);
/** A little five-petal flower on the ground. */
export const Flower = ({ x, solid = false }: { x: number; solid?: boolean }) => (
  <g>
    <path d={`M${x} ${GROUND} V${GROUND - 13} M${x} ${GROUND - 5} q5 -1 7 -6`} />
    {[0, 72, 144, 216, 288].map((a) => (
      <circle key={a} cx={(x + Math.cos(((a - 90) * Math.PI) / 180) * 4).toFixed(1)} cy={(GROUND - 17 + Math.sin(((a - 90) * Math.PI) / 180) * 4).toFixed(1)} r="2.8" fill={solid ? INK : PAPER} />
    ))}
    <circle cx={x} cy={GROUND - 17} r="1.6" fill={solid ? PAPER : INK} />
  </g>
);

export const Note = ({ x, y }: { x: number; y: number }) => <path d={`M${x} ${y} v-12 l8 -3 v12 M${x} ${y} a3 2.4 0 1 1 -0.1 0 M${x + 8} ${y - 3} a3 2.4 0 1 1 -0.1 0`} />;

// ---------------------------------------------------------------- garden (story 2)
/** A seed: a small solid teardrop, with an optional sparkle so a child spots it. */
export const Seed = ({ x, y = GROUND - 4, sparkle = false }: { x: number; y?: number; sparkle?: boolean }) => (
  <g>
    <path d={`M${x} ${y - 5} q4 3 0 9 q-4 -6 0 -9 z`} fill={INK} />
    {sparkle ? <path d={`M${x - 10} ${y - 8} l-4 -4 M${x} ${y - 13} v-6 M${x + 10} ${y - 8} l4 -4 M${x - 12} ${y + 1} h-5 M${x + 12} ${y + 1} h5`} /> : null}
  </g>
);
/** A little mound of soil (dot texture), where the seed sleeps. */
export const Mound = ({ x, w = 44, h = 11 }: { x: number; w?: number; h?: number }) => (
  <path d={`M${x - w / 2} ${GROUND} Q${x} ${GROUND - h * 2} ${x + w / 2} ${GROUND} Z`} fill="url(#dots)" />
);
/** A small garden spade lying on the grass. */
export const Spade = ({ x, y = GROUND - 3 }: { x: number; y?: number }) => (
  <g>
    <path d={`M${x - 22} ${y - 2} L${x - 6} ${y}`} strokeWidth={SW * 1.8} />
    <path d={`M${x - 6} ${y - 5} Q${x + 10} ${y - 5} ${x + 14} ${y + 1} Q${x + 10} ${y + 5} ${x - 6} ${y + 4} Z`} fill={PAPER} />
  </g>
);
/** A rain cloud with gentle drops. */
export const RainCloud = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => (
  <g>
    {Cloud({ x, y, s })}
    <path d={[6, 16, 26, 36].map((dx, i) => `M${x + dx * s} ${y + 8 + (i % 2) * 8} l-2 7`).join(" ")} />
    <path d={[11, 21, 31].map((dx, i) => `M${x + dx * s} ${y + 22 + (i % 2) * 7} l-2 7`).join(" ")} />
  </g>
);
/** A leaf on a stem: almond shape with a hatch texture, pointing left or right. */
export const StemLeaf = ({ x, y, dir = 1, s = 1 }: { x: number; y: number; dir?: 1 | -1; s?: number }) => (
  <path d={`M${x} ${y} q${dir * 8 * s} ${-10 * s} ${dir * 20 * s} ${-6 * s} q${-dir * 8 * s} ${10 * s} ${-dir * 20 * s} ${6 * s} z`} fill="url(#hatch)" />
);
/** A sprout or a growing plant: a gently curved stem `h` tall with leaves, and a bud on top if asked. */
export const Plant = ({ x, h, leaves = 2, bud = false }: { x: number; h: number; leaves?: number; bud?: boolean }) => {
  const top = GROUND - h;
  const out: ReactNode[] = [<path key="stem" d={`M${x} ${GROUND} C${x - 4} ${GROUND - h * 0.4} ${x + 4} ${GROUND - h * 0.7} ${x} ${top}`} strokeWidth={SW * 1.3} />];
  for (let i = 0; i < leaves; i++) {
    const y = GROUND - (h * (i + 1)) / (leaves + 1);
    out.push(<g key={`l${i}`}>{StemLeaf({ x, y, dir: i % 2 ? -1 : 1, s: Math.min(1, 0.55 + h / 140) })}</g>);
  }
  if (bud) out.push(<path key="bud" d={`M${x} ${top} q-7 -4 0 -16 q7 12 0 16 z M${x - 5} ${top - 2} l5 4 l5 -4`} fill={PAPER} />);
  return <g>{out}</g>;
};
/** A sunflower: stem, two big leaves, outlined petals around a dotted middle. (x, h) = stem foot and height. */
export const Sunflower = ({ x, h, r = 17 }: { x: number; h: number; r?: number }) => {
  const cy = GROUND - h;
  const petals = Array.from({ length: 14 }, (_, i) => {
    const a = (i * 360) / 14;
    return <ellipse key={i} cx={x} cy={cy - r - 6} rx={4} ry={8} transform={`rotate(${a} ${x} ${cy})`} fill={PAPER} />;
  });
  return (
    <g>
      <path d={`M${x} ${GROUND} C${x - 4} ${GROUND - h * 0.4} ${x + 4} ${GROUND - h * 0.7} ${x} ${cy + r}`} strokeWidth={SW * 1.4} />
      {StemLeaf({ x, y: GROUND - h * 0.35, dir: 1, s: 1.2 })}
      {StemLeaf({ x, y: GROUND - h * 0.55, dir: -1, s: 1.2 })}
      {petals}
      <circle cx={x} cy={cy} r={r} fill={PAPER} />
      <circle cx={x} cy={cy} r={r} fill="url(#dots)" />
      <circle cx={x} cy={cy} r={r} />
    </g>
  );
};
/** A slow, friendly snail (for waiting). */
export const Snail = ({ x }: { x: number }) => (
  <g>
    <path d={`M${x - 14} ${GROUND} H${x + 12} q6 0 6 -6 l2 -8 M${x + 18} ${GROUND - 6} l4 -7`} />
    <circle cx={x + 20} cy={GROUND - 15} r="1.3" fill={INK} stroke="none" />
    <circle cx={x + 22} cy={GROUND - 14} r="1.3" fill={INK} stroke="none" />
    <circle cx={x - 2} cy={GROUND - 9} r="9" fill={PAPER} />
    <path d={`M${x - 2} ${GROUND - 9} m-4 0 a4 4 0 1 1 4 4 a2 2 0 1 1 -2 -2`} />
  </g>
);


// ---------------------------------------------------------------- night (story 3)
/** A five-point star, solid, (x, y) its middle; a small sparkle around it when `twinkle`. */
export const Star = ({ x, y, r = 6, twinkle = false }: { x: number; y: number; r?: number; twinkle?: boolean }) => {
  const pts = Array.from({ length: 10 }, (_, i) => {
    const a = ((i * 36 - 90) * Math.PI) / 180;
    const rr = i % 2 ? r * 0.45 : r;
    return `${(x + Math.cos(a) * rr).toFixed(1)} ${(y + Math.sin(a) * rr).toFixed(1)}`;
  });
  return (
    <g>
      <path d={`M${pts.join(" L")} Z`} fill={INK} strokeWidth={SW * 0.6} />
      {twinkle ? <path d={`M${x - r - 4} ${y} h-4 M${x + r + 4} ${y} h4 M${x} ${y + r + 3} v4`} strokeWidth={SW * 0.8} /> : null}
    </g>
  );
};
/** A tiny dot star, for a sky full of them. */
export const Speck = ({ x, y }: { x: number; y: number }) => <circle cx={x} cy={y} r="1.3" fill={INK} stroke="none" />;
/** A crescent moon with a sleepy smile. */
export const Moon = ({ x, y, r = 18 }: { x: number; y: number; r?: number }) => (
  <g>
    <path d={`M${x + r * 0.2} ${y - r} A${r} ${r} 0 1 0 ${x + r * 0.2} ${y + r} A${r * 1.25} ${r * 1.25} 0 0 1 ${x + r * 0.2} ${y - r} Z`} fill={PAPER} />
    <path d={`M${x - r * 0.68} ${y - r * 0.14} q${r * 0.1} ${r * 0.1} ${r * 0.2} 0 M${x - r * 0.68} ${y + r * 0.26} q${r * 0.1} ${r * 0.12} ${r * 0.22} 0`} strokeWidth={SW * 0.8} />
  </g>
);
/** The sun going down: half a sun on the ground line, rays upward. */
export const Sunset = ({ x, r = 16 }: { x: number; r?: number }) => (
  <g>
    <path d={`M${x - r} ${GROUND} A${r} ${r} 0 0 1 ${x + r} ${GROUND}`} fill={PAPER} />
    <path d={[200, 235, 270, 305, 340].map((a) => { const c = Math.cos((a * Math.PI) / 180), d = Math.sin((a * Math.PI) / 180); return `M${(x + c * (r + 5)).toFixed(1)} ${(GROUND + d * (r + 5)).toFixed(1)} L${(x + c * (r + 11)).toFixed(1)} ${(GROUND + d * (r + 11)).toFixed(1)}`; }).join(" ")} />
    <path d={`M${x - 6} ${GROUND - 8} q2 2 4 0 M${x + 2} ${GROUND - 8} q2 2 4 0`} />
  </g>
);
/** A gentle round hill (dot texture), standing on the ground line. */
export const Hill = ({ x, w = 150, h = 34 }: { x: number; w?: number; h?: number }) => (
  <path d={`M${x - w / 2} ${GROUND} Q${x} ${GROUND - h * 2} ${x + w / 2} ${GROUND}`} fill="url(#dots)" />
);
/** The pond from story 1 (an oval of dots), (x0, x1) its ends. */
export const Pond = ({ x0, x1 }: { x0: number; x1: number }) => (
  <g>
    <path d={`M${x0} ${GROUND - 2} a${(x1 - x0) / 2} 9 0 0 1 ${x1 - x0} 0 a${(x1 - x0) / 2} 9 0 0 1 ${x0 - x1} 0 z`} fill="url(#dots)" />
    <path d={`M8 ${GROUND} H${x0} M${x1} ${GROUND} H392`} />
  </g>
);
/** "z z Z": someone is asleep. (x, y) the first little z. */
export const Zzz = ({ x, y }: { x: number; y: number }) => (
  <path d={`M${x} ${y} h5 l-5 6 h5 M${x + 9} ${y - 9} h7 l-7 8 h7 M${x + 21} ${y - 22} h9 l-9 11 h9`} />
);
/**
 * Plum asleep, curled up like a loaf: body, head resting at one end, eyes shut, tail wrapped round.
 * (x, y) = middle of the body on the ground. `blanket` lays a leaf over her.
 */
export function SleepingCat({ x, y = GROUND, k = 1, blanket = false }: { x: number; y?: number; k?: number; blanket?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${k})`} strokeWidth={SW / k}>
      <path d="M-34 0 C-38 -22 -14 -32 6 -30 C26 -28 38 -16 36 0 Z" fill={PAPER} />
      <path d="M35 -8 C46 -12 46 -26 34 -26 C30 -26 30 -21 33 -21" />
      <path d="M-36 -28 L-38 -44 L-28 -34 M-18 -34 L-8 -44 L-11 -29" />
      <circle cx="-23" cy="-18" r="16" fill={PAPER} />
      <path d="M-31 -18 Q-28 -15 -25 -18 M-19 -18 Q-16 -15 -13 -18" />
      <path d="M-23.5 -12 L-20.5 -12 L-22 -10 Z" fill={INK} />
      <path d="M-22 -10 Q-24 -7 -26 -8 M-22 -10 Q-20 -7 -18 -8" />
      <path d="M-34 -13 L-45 -15 M-34 -10 L-44 -8 M-12 -13 L-2 -15 M-12 -10 L-2 -8" />
      {blanket ? (
        <g>
          <path d="M-8 -6 Q4 -40 40 -14 Q18 2 -8 -6 Z" fill="url(#hatch)" />
          <path d="M-12 -4 L34 -16" />
        </g>
      ) : null}
    </g>
  );
}
