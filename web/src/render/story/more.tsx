import type { ReactNode } from "react";
import { GROUND, INK, PAPER, SW } from "./parts";

/**
 * More story parts (2026-10-09, stories 4–13): rain, apples, snow, the pond's friends, a party,
 * shadows, a paper boat, pebbles and the seaside. Same drawing language as parts.tsx: plain SVG made
 * by functions (satori), 1-bit outlines, dots/hatch for "colour". Textured shapes that must hide what
 * is behind them are drawn twice (paper first, then the texture), since a pattern is see-through.
 */
const at = (x: number, y: number, s = 1, flip = false) => ({ transform: `translate(${x} ${y}) scale(${flip ? -s : s} ${s})`, strokeWidth: SW / s });

/** A filled shape that hides what's behind it: paper underneath, then the texture and outline. */
function Solid({ d, fill }: { d: string; fill: "dots" | "hatch" | "paper" | "ink" }) {
  if (fill === "paper") return <path d={d} fill={PAPER} />;
  if (fill === "ink") return <path d={d} fill={INK} />;
  return (
    <g>
      <path d={d} fill={PAPER} stroke="none" />
      <path d={d} fill={`url(#${fill})`} />
    </g>
  );
}

/** Draw `node` mirrored left-right about x (for Bird and Snail, which only face right). */
export const Mirror = (x: number, node: ReactNode) => <g transform={`translate(${2 * x} 0) scale(-1 1)`}>{node}</g>;

/** A small feather lying on the ground (a clue). */
export const Feather = ({ x, y = GROUND - 3 }: { x: number; y?: number }) => (
  <g transform={`translate(${x} ${y}) rotate(-14)`}>
    {Solid({ d: "M-14 0 Q-4 -8 14 -2 Q-2 4 -14 0 Z", fill: "hatch" })}
    <path d="M-18 1 L14 -2" />
  </g>
);

/** The ground line, broken where a puddle or pond sits in it. */
export function GroundGaps({ gaps }: { gaps: [number, number][] }) {
  const edges = [8, ...gaps.flat(), 392];
  let d = "";
  for (let i = 0; i < edges.length; i += 2) d += `M${edges[i]} ${GROUND} H${edges[i + 1]} `;
  return <path d={d} />;
}

export const Heart = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => (
  <g {...at(x, y, s)}>
    <path d="M0 -3 c-4 -7 -14 -1 -7 6 l7 6 l7 -6 c7 -7 -3 -13 -7 -6 z" fill={INK} />
  </g>
);
export const Tear = ({ x, y }: { x: number; y: number }) => <path d={`M${x} ${y} q-3 5 0 7 q3 -2 0 -7 z`} fill={INK} />;
export const Gulls = ({ x, y }: { x: number; y: number }) => <path d={`M${x} ${y} q5 -5 10 0 q5 -5 10 0 M${x + 30} ${y - 10} q4 -4 8 0 q4 -4 8 0`} />;
/** Little lines around something that just moved or bounced. */
export const Bounce = ({ x, y, w = 30 }: { x: number; y: number; w?: number }) => <path d={`M${x - w / 2} ${y} l-5 4 M${x + w / 2} ${y} l5 4 M${x} ${y + 2} v6`} />;

// ---------------------------------------------------------------- rain
/** Slanted rain, scattered the same way every time. */
export function Rain({ x0, x1, y0 = 16, y1 = 120, n = 16 }: { x0: number; x1: number; y0?: number; y1?: number; n?: number }) {
  let seed = 7;
  const r = () => ((seed = (seed * 9301 + 49297) % 233280), seed / 233280);
  let d = "";
  for (let i = 0; i < n; i++) d += `M${(x0 + r() * (x1 - x0)).toFixed(1)} ${(y0 + r() * (y1 - y0)).toFixed(1)} l-2 7 `;
  return <path d={d} />;
}
/** A puddle sunk into the ground (use GroundGaps around it). */
export const Puddle = ({ x, w = 80 }: { x: number; w?: number }) => (
  <g>
    <ellipse cx={x} cy={GROUND + 1} rx={w / 2} ry={6} fill="url(#dots)" />
    <path d={`M${x - w * 0.22} ${GROUND + 1} h${w * 0.12} M${x + w * 0.08} ${GROUND + 2} h${w * 0.14}`} stroke={PAPER} strokeWidth={SW * 1.6} />
  </g>
);
/** A splash: droplets leaping out both sides. (x, y) the middle of the splash. */
export const Splash = ({ x, y = GROUND - 2, s = 1 }: { x: number; y?: number; s?: number }) => (
  <g {...at(x, y, s)}>
    <path d="M-10 0 Q-16 -6 -20 -14 M-4 -4 L-6 -18 M4 -4 L6 -18 M10 0 Q16 -6 20 -14" />
    <g fill={INK} stroke="none">
      <circle cx="-23" cy="-20" r="2" />
      <circle cx="-7" cy="-24" r="1.8" />
      <circle cx="7" cy="-24" r="1.8" />
      <circle cx="23" cy="-20" r="2" />
    </g>
  </g>
);
/** An umbrella: (x, y) is the middle of the canopy's rim; the handle hangs `h` below. */
export const Umbrella = ({ x, y, s = 1, rot = 0, h = 44 }: { x: number; y: number; s?: number; rot?: number; h?: number }) => (
  <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${s})`} strokeWidth={SW / s}>
    <path d={`M0 0 V${h} q0 6 -6 6 q-5 0 -5 -5`} />
    {Solid({ d: "M-28 0 Q-28 -26 0 -26 Q28 -26 28 0 Q21 -5 14 0 Q7 -5 0 0 Q-7 -5 -14 0 Q-21 -5 -28 0 Z", fill: "hatch" })}
    <path d="M0 -26 Q-6 -12 -14 0 M0 -26 Q6 -12 14 0 M0 -26 v-5" />
  </g>
);
/** A rainbow standing on the ground: a dotted band with a line through its middle. */
export const Rainbow = ({ x, r = 96, y = GROUND }: { x: number; r?: number; y?: number }) => (
  <g>
    <path d={`M${x - r} ${y} A${r} ${r} 0 0 1 ${x + r} ${y} L${x + r - 18} ${y} A${r - 18} ${r - 18} 0 0 0 ${x - r + 18} ${y} Z`} fill="url(#dots)" />
    <path d={`M${x - r + 9} ${y} A${r - 9} ${r - 9} 0 0 1 ${x + r - 9} ${y}`} />
  </g>
);

// ---------------------------------------------------------------- apples
export const Apple = ({ x, y = GROUND - 5, r = 5 }: { x: number; y?: number; r?: number }) => (
  <g>
    <circle cx={x} cy={y} r={r + 1.4} fill={PAPER} stroke="none" />
    <circle cx={x} cy={y} r={r} fill={INK} />
    <path d={`M${x - r * 0.45} ${y - r * 0.2} q0 -2 2 -3`} stroke={PAPER} strokeWidth={SW * 0.8} />
    <path d={`M${x} ${y - r} l1 -4`} />
    <path d={`M${x + 1} ${y - r - 3} q5 -4 8 -1 q-4 3 -8 1 z`} fill={PAPER} strokeWidth={SW * 0.8} />
  </g>
);
/** A woven basket; `apples` (0–5) peek over the rim. (x) the middle of its foot. */
export function Basket({ x, apples = 0, s = 1 }: { x: number; apples?: number; s?: number }) {
  const spots: [number, number][] = [[-11, -21], [0, -22], [11, -21], [-5.5, -32], [5.5, -32]];
  return (
    <g {...at(x, GROUND, s)}>
      {spots.slice(0, apples).map(([ax, ay], i) => (
        <g key={i}>{Apple({ x: ax, y: ay, r: 5 })}</g>
      ))}
      <path d="M-15 -17 Q0 -44 15 -17" strokeWidth={(SW * 1.4) / s} />
      {Solid({ d: "M-18 -17 L18 -17 L14 0 L-14 0 Z", fill: "hatch" })}
      <path d="M-20 -17 H20" strokeWidth={(SW * 2) / s} />
    </g>
  );
}
/** A picnic cloth on the grass. */
export const Cloth = ({ x0, x1 }: { x0: number; x1: number }) => Solid({ d: `M${x0} ${GROUND} L${x1} ${GROUND} L${x1 - 12} ${GROUND - 7} L${x0 + 12} ${GROUND - 7} Z`, fill: "hatch" });

// ---------------------------------------------------------------- snow
export const Snowflake = ({ x, y, r = 4 }: { x: number; y: number; r?: number }) => (
  <path d={`M${x - r} ${y} h${2 * r} M${x - r / 2} ${(y - r * 0.87).toFixed(1)} l${r} ${(r * 1.73).toFixed(1)} M${x + r / 2} ${(y - r * 0.87).toFixed(1)} l${-r} ${(r * 1.73).toFixed(1)}`} strokeWidth={SW * 0.8} />
);
const FLAKES: [number, number][] = [[24, 22], [70, 50], [118, 18], [160, 64], [206, 30], [252, 56], [296, 20], [340, 48], [380, 26], [44, 92], [372, 92], [226, 92]];
/** Snow falling: flakes at fixed places (drop some with `skip`). */
export const Snowfall = ({ skip = [] }: { skip?: number[] }) => (
  <g>
    {FLAKES.filter((_, i) => !skip.includes(i)).map(([x, y]) => (
      <g key={`${x},${y}`}>{Snowflake({ x, y })}</g>
    ))}
  </g>
);
/** Snowy ground: the line with soft drifts. */
export const SnowGround = () => <path d={`M8 ${GROUND} H392 M30 ${GROUND} q22 -9 44 0 M300 ${GROUND} q28 -10 56 0`} />;
/** Footprints in the snow, just in front of the ground line, from x0 to x1. */
export function Footprints({ x0, x1, small = false }: { x0: number; x1: number; small?: boolean }) {
  const out: ReactNode[] = [];
  const step = small ? 9 : 14;
  for (let x = x0, i = 0; x <= x1; x += step, i++) out.push(<ellipse key={x} cx={x} cy={GROUND + (i % 2 ? 7 : 4)} rx={small ? 1.4 : 2.6} ry={small ? 1 : 1.5} fill={INK} stroke="none" />);
  return <g>{out}</g>;
}
/** A snow-cat: two snowballs with ears, twig arms; pebble eyes and a scarf when given. */
export const SnowCat = ({ x, k = 1, eyes = false, scarf = false, ball = false }: { x: number; k?: number; eyes?: boolean; scarf?: boolean; ball?: boolean }) =>
  ball ? (
    <g {...at(x, GROUND, k)}>
      <circle cx="0" cy="-24" r="24" fill={PAPER} />
      <path d="M-16 -34 q10 -8 22 -4" strokeWidth={(SW * 0.7) / k} />
    </g>
  ) : (
    <g {...at(x, GROUND, k)}>
      <path d="M-20 -32 l-14 -8 l-3 -6 M-28 -36 l-4 3 M20 -32 l14 -8 l3 -6 M28 -36 l4 3" />
      <circle cx="0" cy="-22" r="22" fill={PAPER} />
      <path d="M-13 -64 L-11 -80 L-3 -70 M3 -70 L11 -80 L13 -64" />
      <circle cx="0" cy="-56" r="16" fill={PAPER} />
      {eyes ? (
        <g fill={INK} stroke="none">
          <circle cx="-6" cy="-58" r="2.4" />
          <circle cx="6" cy="-58" r="2.4" />
        </g>
      ) : null}
      <path d="M-1.5 -53 L1.5 -53 L0 -51 Z" fill={INK} />
      <path d="M0 -51 Q-3 -48 -5 -50 M0 -51 Q3 -48 5 -50" />
      {scarf ? (
        <g>
          {Solid({ d: "M-15 -43 Q0 -37 15 -43 L15 -37 Q0 -31 -15 -37 Z", fill: "hatch" })}
          {Solid({ d: "M7 -38 L10 -22 L16 -23 L14 -39 Z", fill: "hatch" })}
        </g>
      ) : null}
    </g>
  );
/** Plum's scarf, drawn over a `Cat` with the same x, y, k. */
export const Scarf = ({ x, y = GROUND, k = 1 }: { x: number; y?: number; k?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${k}) translate(-60 -97)`} strokeWidth={SW / k}>
    {Solid({ d: "M68 64 L71 80 L78 79 L76 63 Z", fill: "hatch" })}
    {Solid({ d: "M44 59 Q60 66 76 59 L77 65 Q60 73 43 65 Z", fill: "hatch" })}
  </g>
);

// ---------------------------------------------------------------- the pond's friends
/** A round bush (dotted), hiding whatever is behind it. */
export function Bush({ x, w = 64, h = 34 }: { x: number; w?: number; h?: number }) {
  const X = (f: number) => (x + f * w).toFixed(1);
  const Y = (f: number) => (GROUND - f * h).toFixed(1);
  // Four soft lobes on top, so it reads as a bush rather than a loaf.
  const d = `M${X(-0.5)} ${GROUND} C${X(-0.56)} ${Y(0.5)} ${X(-0.44)} ${Y(0.82)} ${X(-0.3)} ${Y(0.74)} C${X(-0.28)} ${Y(1.08)} ${X(-0.04)} ${Y(1.14)} ${X(0.02)} ${Y(0.9)} C${X(0.1)} ${Y(1.16)} ${X(0.34)} ${Y(1.08)} ${X(0.32)} ${Y(0.76)} C${X(0.48)} ${Y(0.8)} ${X(0.58)} ${Y(0.42)} ${X(0.5)} ${GROUND} Z`;
  return (
    <g>
      {Solid({ d, fill: "dots" })}
      <path d={`M${X(-0.3)} ${Y(0.74)} q4 2 6 6 M${X(0.02)} ${Y(0.9)} q-2 4 -1 8 M${X(0.32)} ${Y(0.76)} q-4 2 -5 6`} />
    </g>
  );
}
/** Frog: sitting, big eyes on top, a wide smile. (x, y) the middle of its bottom. */
export const Frog = ({ x, y = GROUND, s = 1 }: { x: number; y?: number; s?: number }) => (
  <g {...at(x, y, s)}>
    <path d="M-12 0 q-7 -1 -9 -7 M12 0 q7 -1 9 -7" />
    <circle cx="-6" cy="-15" r="4.6" fill={PAPER} />
    <circle cx="6" cy="-15" r="4.6" fill={PAPER} />
    <path d="M-13 0 Q-14 -15 0 -15 Q14 -15 13 0 Z" fill={PAPER} />
    <path d="M-10.4 -16 A4.6 4.6 0 0 1 -1.4 -16 M1.4 -16 A4.6 4.6 0 0 1 10.4 -16" />
    <g fill={INK} stroke="none">
      <circle cx="-6" cy="-15.5" r="1.8" />
      <circle cx="6" cy="-15.5" r="1.8" />
      <circle cx="-7" cy="-3" r="1.3" />
      <circle cx="7" cy="-4" r="1.1" />
    </g>
    <path d="M-6 -8 Q0 -4 6 -8" />
  </g>
);
export const LilyPad = ({ x, y = GROUND - 1, w = 28 }: { x: number; y?: number; w?: number }) => (
  <g>
    {Solid({ d: `M${x} ${y} L${x + w / 2} ${y - 1.5} A${w / 2} 4 0 1 0 ${x + w / 2} ${y + 1.5} Z`, fill: "hatch" })}
  </g>
);
/** Cattails at the pond's edge. */
export const Reeds = ({ x }: { x: number }) => (
  <g>
    <path d={`M${x} ${GROUND} v-42 M${x + 7} ${GROUND} v-32 M${x - 7} ${GROUND} q-6 -14 -4 -30 M${x + 12} ${GROUND} q6 -12 6 -24`} />
    <ellipse cx={x} cy={GROUND - 46} rx={2.6} ry={7} fill={INK} />
    <ellipse cx={x + 7} cy={GROUND - 36} rx={2.6} ry={7} fill={INK} />
  </g>
);

// ---------------------------------------------------------------- party
export function Cake({ x, candles = 3, lit = true }: { x: number; candles?: number; lit?: boolean }) {
  const cs = Array.from({ length: candles }, (_, i) => (i - (candles - 1) / 2) * 12);
  return (
    <g transform={`translate(${x} ${GROUND})`}>
      <path d="M-32 0 H32" strokeWidth={SW * 1.6} />
      {cs.map((cx) => (
        <g key={cx}>
          <rect x={cx - 1.8} y={-38} width={3.6} height={12} fill={PAPER} />
          {lit ? <path d={`M${cx} -41 q-3.5 -4 0 -10 q3.5 6 0 10 z`} fill={INK} /> : <path d={`M${cx} -42 q-3 -4 0 -8 q3 -4 0 -8`} strokeWidth={SW * 0.8} />}
        </g>
      ))}
      <rect x={-24} y={-26} width={48} height={24} rx={2} fill={PAPER} />
      <rect x={-24} y={-13} width={48} height={6} fill="url(#dots)" stroke="none" />
      <path d="M-24 -20 q4 5 8 0 q4 5 8 0 q4 5 8 0 q4 5 8 0 q4 5 8 0 q4 5 8 0" />
    </g>
  );
}
/** A balloon on a wavy string; (x, y) the balloon's middle, the string `len` long. */
export const Balloon = ({ x, y, solid = false, len = 40 }: { x: number; y: number; solid?: boolean; len?: number }) => (
  <g>
    <path d={`M${x} ${y + 13} q-5 ${len / 4} 0 ${len / 2} q5 ${len / 4} 0 ${len / 2}`} strokeWidth={SW * 0.8} />
    <ellipse cx={x} cy={y} rx={9} ry={11.5} fill={solid ? INK : PAPER} />
    <path d={`M${x - 2.5} ${y + 14} L${x + 2.5} ${y + 14} L${x} ${y + 11} Z`} fill={INK} />
    {solid ? <path d={`M${x - 5} ${y - 3} q0 -4 4 -6`} stroke={PAPER} /> : null}
  </g>
);
/** A present with a ribbon and a bow. (x) the middle of its foot. */
export const Present = ({ x, w = 26, h = 20, y = GROUND }: { x: number; w?: number; h?: number; y?: number }) => (
  <g>
    <rect x={x - w / 2} y={y - h} width={w} height={h} fill={PAPER} />
    <path d={`M${x} ${y} V${y - h} M${x - w / 2} ${y - h / 2} H${x + w / 2}`} strokeWidth={SW * 2.2} />
    <path d={`M${x} ${y - h} C${x - 4} ${y - h - 10} ${x - 14} ${y - h - 6} ${x} ${y - h} Z M${x} ${y - h} C${x + 4} ${y - h - 10} ${x + 14} ${y - h - 6} ${x} ${y - h} Z`} fill={PAPER} />
  </g>
);
/** Little flags on a sagging string, from (x0, y) to (x1, y). */
export function Bunting({ x0, x1, y, sag = 12 }: { x0: number; x1: number; y: number; sag?: number }) {
  const cx = (x0 + x1) / 2;
  const cy = y + sag * 2;
  const n = Math.max(3, Math.floor((x1 - x0) / 22));
  const flags: ReactNode[] = [];
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const px = (1 - t) * (1 - t) * x0 + 2 * t * (1 - t) * cx + t * t * x1;
    const py = (1 - t) * (1 - t) * y + 2 * t * (1 - t) * cy + t * t * y;
    flags.push(<path key={i} d={`M${(px - 6).toFixed(1)} ${py.toFixed(1)} L${(px + 6).toFixed(1)} ${py.toFixed(1)} L${px.toFixed(1)} ${(py + 12).toFixed(1)} Z`} fill={i % 2 ? INK : PAPER} />);
  }
  return (
    <g>
      <path d={`M${x0} ${y} Q${cx} ${cy} ${x1} ${y}`} />
      {flags}
    </g>
  );
}

// ---------------------------------------------------------------- shadows
/** A garden wall of bricks. */
export function Wall({ x0, x1, h = 96 }: { x0: number; x1: number; h?: number }) {
  let d = "";
  for (let y = GROUND - 12, row = 0; y > GROUND - h; y -= 12, row++) {
    d += `M${x0} ${y} H${x1} `;
    for (let x = x0 + (row % 2 ? 12 : 24); x < x1; x += 24) d += `M${x} ${y} v12 `;
  }
  d += `M${x0 + 24} ${GROUND - h} v${h % 12 || 12} `;
  return (
    <g>
      <rect x={x0} y={GROUND - h} width={x1 - x0} height={h} fill={PAPER} />
      <path d={d} strokeWidth={SW * 0.6} />
    </g>
  );
}
/** Plum's shadow: her outline in solid ink (no face). Same placing as `Cat`; `sy` stretches it tall. */
export const CatShadow = ({ x, y = GROUND, k = 1, sy = 1, flip = false }: { x: number; y?: number; k?: number; sy?: number; flip?: boolean }) => (
  <g transform={`translate(${x} ${y}) scale(${flip ? -k : k} ${k * sy}) translate(-60 -97)`} fill={INK} strokeWidth={SW / k}>
    <path d="M80 92 C96 94 104 84 99 72 C96 66 90 68 92 73" fill="none" strokeWidth={(SW * 2.6) / k} />
    <path d="M46 61 C38 72 36 86 40 97 L80 97 C84 86 82 72 74 61 Z" />
    <path d="M45 38 L47 19 L58 31 Z M62 31 L73 19 L75 38 Z" />
    <circle cx="60" cy="46" r="17" />
  </g>
);
/** The shadow of Plum curled up (the `SleepingCat` outline in ink). */
export const LoafShadow = ({ x, y = GROUND, k = 1 }: { x: number; y?: number; k?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${k})`} fill={INK} strokeWidth={SW / k}>
    <path d="M-34 0 C-38 -22 -14 -32 6 -30 C26 -28 38 -16 36 0 Z" />
    <path d="M-36 -28 L-38 -44 L-28 -34 Z M-18 -34 L-8 -44 L-11 -29 Z" />
    <circle cx="-23" cy="-18" r="16" />
  </g>
);

// ---------------------------------------------------------------- boat
/** A folded paper boat on the water; (x, y) the middle of its waterline. */
export const PaperBoat = ({ x, y = GROUND - 2, s = 1, rot = 0 }: { x: number; y?: number; s?: number; rot?: number }) => (
  <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${s})`} strokeWidth={SW / s}>
    {Solid({ d: "M-10 -8 L0 -28 L10 -8 Z", fill: "hatch" })}
    <path d="M-20 -8 L20 -8 L12 1 L-12 1 Z" fill={PAPER} />
  </g>
);
/** Little ripples on the water. */
export const Ripples = ({ x, y = GROUND - 1 }: { x: number; y?: number }) => <path d={`M${x - 14} ${y} q3 -2 6 0 M${x + 8} ${y} q3 -2 6 0`} />;

// ---------------------------------------------------------------- pebbles
/** A tower of round pebbles, biggest at the bottom; `n` pebbles. */
export function Pebbles({ x, n = 5 }: { x: number; n?: number }) {
  const out: ReactNode[] = [];
  let y = GROUND;
  for (let i = 0; i < n; i++) {
    const w = 13 - i * 1.2;
    const h = 5.5 - i * 0.2;
    const d = `M${x - w} ${y - h} a${w} ${h} 0 1 0 ${2 * w} 0 a${w} ${h} 0 1 0 ${-2 * w} 0 z`;
    out.push(<g key={i}>{i % 2 ? Solid({ d, fill: "dots" }) : <path d={d} fill={PAPER} />}</g>);
    y -= 2 * h - 0.6;
  }
  return <g>{out}</g>;
}
/** Pebbles tumbled over on the ground. */
export const Tumbled = ({ x }: { x: number }) => (
  <g>
    {[
      [-26, 5, 12, 0],
      [-6, 4.5, 10, 1],
      [14, 5, 11, 0],
      [34, 4, 8, 1],
      [-40, 4, 7, 1],
    ].map(([dx, h, w, dots]) => {
      const d = `M${x + dx - w} ${GROUND - h} a${w} ${h} 0 1 0 ${2 * w} 0 a${w} ${h} 0 1 0 ${-2 * w} 0 z`;
      return <g key={dx}>{dots ? Solid({ d, fill: "dots" }) : <path d={d} fill={PAPER} />}</g>;
    })}
  </g>
);

// ---------------------------------------------------------------- seaside
/** The sea behind the beach: horizon, little waves, and the foamy edge where it meets the sand. */
export function Sea({ shore = 124 }: { shore?: number }) {
  let foam = `M8 ${shore}`;
  for (let x = 8; x < 392; x += 24) foam += ` q6 -5 12 0 q6 5 12 0`;
  const waves = [[40, 110], [120, 104], [210, 112], [300, 106], [360, 114], [90, 116], [260, 116]]
    .map(([x, y]) => `M${x} ${y} q4 -4 8 0 q4 -4 8 0`)
    .join(" ");
  return (
    <g>
      <path d="M8 96 H392" />
      <path d={waves} strokeWidth={SW * 0.8} />
      <path d={foam} />
    </g>
  );
}
export const Shell = ({ x, y = GROUND, s = 1 }: { x: number; y?: number; s?: number }) => (
  <g {...at(x, y, s)}>
    <path d="M-9 0 Q-13 -12 0 -15 Q13 -12 9 0 Z" fill={PAPER} />
    <path d="M0 0 L-6 -12 M0 0 L0 -15 M0 0 L6 -12 M-4 0 h8" />
  </g>
);
export const Sandcastle = ({ x, s = 1, flag = true }: { x: number; s?: number; flag?: boolean }) => (
  <g {...at(x, GROUND, s)}>
    {flag ? <path d="M0 -44 V-58 L11 -54 L0 -50 Z" fill={INK} /> : null}
    {Solid({ d: "M-10 -20 V-40 H-6 V-44 H-2 V-40 H2 V-44 H6 V-40 H10 V-20 Z", fill: "dots" })}
    {Solid({ d: "M-26 0 V-20 H-20 V-25 H-14 V-20 H-8 V-25 H-2 V-20 H2 V-25 H8 V-20 H14 V-25 H20 V-20 H26 V0 Z", fill: "dots" })}
    <path d="M-5 0 V-7 A5 5 0 0 1 5 -7 V0 Z" fill={INK} />
  </g>
);
export const Bucket = ({ x, s = 1 }: { x: number; s?: number }) => (
  <g {...at(x, GROUND, s)}>
    <path d="M-9 -16 Q0 -28 9 -16" />
    {Solid({ d: "M-9 -16 L9 -16 L7 0 L-7 0 Z", fill: "hatch" })}
  </g>
);
/** A friendly crab with eyes on stalks and round claws held up. */
export const Crab = ({ x, s = 1 }: { x: number; s?: number }) => (
  <g {...at(x, GROUND, s)}>
    <path d="M-10 -2 l-5 4 M-6 -1 l-3 3 M6 -1 l3 3 M10 -2 l5 4 M-11 -6 L-18 -12 M11 -6 L18 -12 M-4 -12 v-6 M4 -12 v-6" />
    <path d="M-20 -11 a4.5 4.5 0 1 1 3 -6 l-3 3 z M20 -11 a4.5 4.5 0 1 0 -3 -6 l3 3 z" fill={PAPER} />
    <path d="M-13 -1 Q-13 -13 0 -13 Q13 -13 13 -1 Z" fill={PAPER} />
    <g fill={INK} stroke="none">
      <circle cx="-4" cy="-19" r="2.1" />
      <circle cx="4" cy="-19" r="2.1" />
    </g>
    <path d="M-4 -6 q4 3 8 0" />
  </g>
);
/** A big wave curling over towards the shore, at x. */
export const BigWave = ({ x }: { x: number }) => (
  Solid({ d: `M${x - 46} 136 Q${x - 14} 134 ${x - 6} 104 Q${x + 2} 84 ${x + 24} 92 Q${x + 34} 98 ${x + 26} 104 Q${x + 12} 100 ${x + 10} 114 Q${x + 12} 132 ${x + 44} 136 Z`, fill: "hatch" })
);
