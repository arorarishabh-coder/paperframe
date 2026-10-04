import type { CSSProperties, ReactNode } from "react";
import { SERIF } from "./fonts";
import type { WeatherIcon } from "./types";

/** Lines a greedy word-wrap needs at about `perLine` characters per line (for height-based fitting). */
/**
 * Width in "average lowercase letters" for Literata: capitals and m/w are wider, i/l/t and
 * punctuation narrower. Lets the char-count estimates below hold for ALL-CAPS and wide text too.
 */
const SPACE = 0.55;
function charWidth(c: string) {
  if (/[mwMW@%]/.test(c)) return 1.6;
  if (/[A-Z]/.test(c)) return 1.35;
  if (/[0-9]/.test(c)) return 1.1;
  if (/[iljtfr.,;:'!|()\-]/.test(c)) return 0.6;
  return 1;
}
export function textWidth(s: string) {
  let w = 0;
  for (const c of s) w += charWidth(c);
  return w;
}

export function wrapLines(text: string, perLine: number) {
  let lines = 1;
  let used = 0;
  for (const w of text.split(/\s+/).filter(Boolean)) {
    const len = textWidth(w);
    const need = used ? used + SPACE + len : len;
    if (need <= perLine) used = need;
    else {
      lines += used ? 1 : 0;
      used = len;
      while (used > perLine) {
        lines++;
        used -= perLine;
      }
    }
  }
  return lines;
}

/** Whole words that fit in `maxLines` lines of about `perLine` characters (no "…": the user dislikes it). */
export function fitWords(text: string, perLine: number, maxLines: number) {
  if (wrapLines(text, perLine) <= maxLines) return text;
  const words = text.split(/\s+/).filter(Boolean);
  while (words.length > 1 && wrapLines(words.join(" "), perLine) > maxLines) words.pop();
  // One word longer than the space (a URL as a title): keep what fits; the Text hard-breaks it.
  while (words[0] && words.length === 1 && wrapLines(words[0], perLine) > maxLines) words[0] = words[0].slice(0, -1);
  return words.join(" ").replace(/[,;:\-–—]+$/, "");
}

export const INK = "#000000";
export const PAPER = "#ffffff";
/** Design hairline (1.5px at 1600 wide) → 1px on the 800px panel. */
export const HAIR = 1;

// ---------- formatting ----------
export const MINUS = "−";
export const deg = (n: number) => {
  const r = Math.round(n);
  return `${r < 0 ? MINUS : ""}${Math.abs(r)}°`; // true minus sign, not a hyphen
};
export const money = (n: number) => `${n < 0 ? MINUS : ""}$${Math.abs(Math.round(n)).toLocaleString("en-US")}`;
export const pctAbs = (n: number, digits = 2) => `${Math.abs(n).toFixed(digits)}%`;

// ---------- layout primitives ----------
export function Page({ width, height, style, children }: { width: number; height: number; style?: CSSProperties; children: ReactNode }) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        width,
        height,
        backgroundColor: PAPER,
        color: INK,
        fontFamily: SERIF,
        // 1-bit at 124 ppi: regular (400) strokes under ~24px quantise to uneven 1-2px stems.
        // Medium is the default; large display type opts back into 400/300 explicitly.
        fontWeight: 500,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

export function HRule({ mt = 0, mb = 0, weight = HAIR }: { mt?: number; mb?: number; weight?: number }) {
  return <div style={{ display: "flex", height: weight, backgroundColor: INK, marginTop: mt, marginBottom: mb, flexShrink: 0 }} />;
}

export function VRule() {
  return <div style={{ display: "flex", width: HAIR, backgroundColor: INK, flexShrink: 0 }} />;
}

/** Small tracked caps label ("PORTFOLIO", "MARKETS"). */
export function Label({ children, size = 13, style }: { children: string; size?: number; style?: CSSProperties }) {
  return (
    <div style={{ display: "flex", fontSize: size, letterSpacing: size * 0.16, fontWeight: 500, ...style }}>
      {children.toUpperCase()}
    </div>
  );
}

export function Text({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return <div style={{ display: "flex", ...style }}>{children}</div>;
}

/** Filled ▲ / ▼ sized to the adjacent text. */
export function Tri({ up, size }: { up: boolean; size: number }) {
  const s = Math.round(size * 0.55);
  return (
    <svg width={s} height={s} viewBox="0 0 10 10" style={{ marginRight: Math.round(size * 0.3) }}>
      <path d={up ? "M5 0.5 L10 9.5 H0 Z" : "M5 9.5 L10 0.5 H0 Z"} fill={INK} />
    </svg>
  );
}

/** "▲ 1.24%" */
export function Change({ value, size, digits = 2, style }: { value: number; size: number; digits?: number; style?: CSSProperties }) {
  return (
    <div style={{ display: "flex", alignItems: "center", fontSize: size, ...style }}>
      <Tri up={value >= 0} size={size} />
      {pctAbs(value, digits)}
    </div>
  );
}

// ---------- graphics ----------
const SUN_RAYS = "M24 4v5M24 33v5M7 21h5M36 21h5M12 9l3.5 3.5M32.5 29.5 36 33M12 33l3.5-3.5M32.5 12.5 36 9";
const SMALL_SUN_RAYS = "M17 3v3M5 15h3M8.5 6.5l2 2M25.5 6.5l-2 2M8.5 23.5l2-2";
const SMALL_CLOUD = "M18 39h19a7 7 0 0 0 0-14 10 10 0 0 0-19-1 7.5 7.5 0 0 0 0 15z";
const CLOUD = (dy: number) => `M12 ${24 + dy}h24a7 7 0 0 0 0-14 10 10 0 0 0-19-1 7.5 7.5 0 0 0-5 15z`;

/** Outline weather glyphs from the design (48×42 grid). */
export function Icon({ name, width, stroke = 2 }: { name: WeatherIcon; width: number; stroke?: number }) {
  const height = Math.round((width * 42) / 48);
  const sw = (stroke * 48) / width; // keep a constant on-panel stroke
  let body: ReactNode;
  switch (name) {
    case "clear":
      body = (
        <>
          <circle cx="24" cy="21" r="8" />
          <path d={SUN_RAYS} />
        </>
      );
      break;
    case "clear-night":
      body = <path d="M28 7a14 14 0 1 0 12 21 11 11 0 0 1-12-21z" />;
      break;
    case "partly":
      body = (
        <>
          <circle cx="17" cy="15" r="6.5" />
          <path d={SMALL_SUN_RAYS} />
          <path d={SMALL_CLOUD} fill={PAPER} />
        </>
      );
      break;
    case "cloudy":
      body = <path d={CLOUD(8)} />;
      break;
    case "fog":
      body = (
        <>
          <path d={CLOUD(0)} />
          <path d="M6 31h34M12 37h26" />
        </>
      );
      break;
    case "drizzle":
      body = (
        <>
          <path d={CLOUD(2)} />
          <path d="M18 32l-1 3M26 32l-1 3M22 37l-1 3M30 37l-1 3" />
        </>
      );
      break;
    case "rain":
      body = (
        <>
          <path d={CLOUD(2)} />
          <path d="M16 31l-2 6M24 31l-2 6M32 31l-2 6" />
        </>
      );
      break;
    case "snow":
      body = (
        <>
          <path d={CLOUD(2)} />
          <path d="M16 33v0M24 35v0M32 33v0M20 39v0M28 39v0" strokeWidth={sw * 1.8} />
        </>
      );
      break;
    case "storm":
      body = (
        <>
          <path d={CLOUD(2)} />
          <path d="M25 29l-4 6h6l-4 6" />
        </>
      );
      break;
  }
  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 48 42"
      fill="none"
      stroke={INK}
      strokeWidth={sw}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {body}
    </svg>
  );
}

export function Heart({ width }: { width: number }) {
  return (
    <svg width={width} height={Math.round((width * 22) / 24)} viewBox="0 0 24 22">
      <path d="M12 21 2.5 11.6A5.6 5.6 0 0 1 12 4.1a5.6 5.6 0 0 1 9.5 7.5z" fill={INK} />
    </svg>
  );
}

/** Polyline path for a series scaled into a box. */
export function seriesPath(values: number[], width: number, height: number, pad = 1) {
  if (values.length < 2) return `M0,${height / 2} L${width},${height / 2}`; // not enough history yet: flat line
  const lo = Math.min(...values);
  const span = Math.max(Math.max(...values) - lo, 1e-9);
  return (
    "M" +
    values
      .map((v, i) => {
        const x = (i / (values.length - 1)) * width;
        const y = pad + (1 - (v - lo) / span) * (height - pad * 2);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" L")
  );
}

export function Sparkline({ values, width, height }: { values: number[]; width: number; height: number }) {
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <path d={seriesPath(values, width, height, 2)} fill="none" stroke={INK} strokeWidth={1.5} strokeLinejoin="round" />
    </svg>
  );
}

/** Pattern defs used for tones: sparse dots (light) and a 50% checker (mid). */
export function patternDefs() {
  return (
    <defs>
      <pattern id="dots" width="4" height="4" patternUnits="userSpaceOnUse">
        <rect x="0" y="0" width="1" height="1" fill={INK} />
      </pattern>
    </defs>
  );
}
