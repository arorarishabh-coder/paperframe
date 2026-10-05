import type { ReactNode } from "react";
import { INK, PAPER } from "./components";
import type { WeatherIcon } from "./types";

/**
 * The weather cat (Reddit research A9: "the cat image changed with the weather type, rain = rain
 * hat…", top ask on a 239↑ post). Same outline language as the icons: 1-bit, round caps, no fills
 * except small solid details (eyes, nose, sunglasses). Drawn in a 120×105 box.
 */
const VB_W = 120;
const VB_H = 105;

function Cat({ eyes = "open", ears = "up" }: { eyes?: "open" | "closed" | "wide" | "shades"; ears?: "up" | "flat" }) {
  const earL = ears === "up" ? "M45 38 L47 19 L58 31" : "M44 40 L39 27 L55 33";
  const earR = ears === "up" ? "M62 31 L73 19 L75 38" : "M65 33 L81 27 L76 40";
  return (
    <g>
      {/* tail, body, feet */}
      <path d="M80 92 C96 94 104 84 99 72 C96 66 90 68 92 73" />
      <path d="M46 61 C38 72 36 86 40 97 L80 97 C84 86 82 72 74 61" fill={PAPER} />
      <path d="M48 97 C48 92 56 92 56 97 M64 97 C64 92 72 92 72 97" />
      {/* head and ears */}
      <path d={earL} />
      <path d={earR} />
      <circle cx="60" cy="46" r="17" fill={PAPER} />
      {eyes === "open" ? (
        <g>
          <circle cx="53" cy="44" r="2.2" fill={INK} stroke="none" />
          <circle cx="67" cy="44" r="2.2" fill={INK} stroke="none" />
        </g>
      ) : eyes === "wide" ? (
        <g>
          <circle cx="53" cy="44" r="3.6" />
          <circle cx="67" cy="44" r="3.6" />
          <circle cx="53" cy="44" r="1.2" fill={INK} stroke="none" />
          <circle cx="67" cy="44" r="1.2" fill={INK} stroke="none" />
        </g>
      ) : eyes === "closed" ? (
        <path d="M49 45 Q53 48 57 45 M63 45 Q67 48 71 45" />
      ) : (
        <g>
          <rect x="46" y="40" width="12" height="7" rx="3" fill={INK} />
          <rect x="62" y="40" width="12" height="7" rx="3" fill={INK} />
          <path d="M58 42 L62 42 M46 42 L42 40 M74 42 L78 40" />
        </g>
      )}
      {/* nose, mouth, whiskers */}
      <path d="M58.5 50 L61.5 50 L60 52 Z" fill={INK} />
      <path d="M60 52 Q57 55 55 53 M60 52 Q63 55 65 53" />
      <path d="M48 51 L36 49 M48 54 L37 56 M72 51 L84 49 M72 54 L83 56" />
    </g>
  );
}

const Rain = ({ x = [30, 44, 86, 98], y = 64 }: { x?: number[]; y?: number }) => <path d={x.map((xi, i) => `M${xi} ${y + (i % 2) * 10} l-3 8`).join(" ")} />;
const Cloud = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => {
  const n = (v: number) => +(v * s).toFixed(2);
  return <path d={`M${x + n(6)} ${y + n(22)} H${x + n(34)} a${n(8)} ${n(8)} 0 0 0 0 ${-n(16)} a${n(11)} ${n(11)} 0 0 0 ${-n(21)} ${-n(3)} a${n(9)} ${n(9)} 0 0 0 ${-n(7)} ${n(19)} z`} fill={PAPER} />;
};
/** Three crossing strokes: reads as a snowflake at 2.4 px, without closing up into a blob. */
const Flake = ({ x, y }: { x: number; y: number }) => <path d={`M${x - 6} ${y} h12 M${x - 3} ${y - 5.2} l6 10.4 M${x + 3} ${y - 5.2} l-6 10.4`} />;

export function WeatherCat({ icon, width, isDay = true }: { icon: WeatherIcon; width: number; isDay?: boolean }) {
  const height = Math.round((width * VB_H) / VB_W);
  const sw = (2.4 * VB_W) / width; // ~2.4 px on the panel at any size
  let scene: ReactNode;
  switch (icon) {
    case "clear": // sunglasses, sun
      scene = (
        <g>
          <circle cx="100" cy="15" r="7" />
          <path d="M100 2 v4 M100 24 v4 M87 15 h4 M109 15 h4 M91 6 l3 3 M106 21 l3 3 M109 6 l-3 3 M91 24 l3 -3" />
          {Cat({eyes: "shades"})}
        </g>
      );
      break;
    case "clear-night": // asleep under the moon
      scene = (
        <g>
          <path d="M100 6 a10 10 0 1 0 9 14 a8 8 0 0 1 -9 -14 z" />
          <path d="M18 14 l0 6 M15 17 l6 0 M30 6 l0 4 M28 8 l4 0" />
          <path d="M80 28 h6 l-6 7 h6 M90 18 h4 l-4 5 h4" />
          {Cat({eyes: "closed"})}
        </g>
      );
      break;
    case "partly": // the sun (or moon) peeking out from behind a cloud
      scene = isDay ? (
        <g>
          <circle cx="92" cy="15" r="8" />
          <path d="M92 2 v4 M79 15 h4 M83 6 l3 3 M101 6 l-3 3" />
          {Cloud({ x: 84, y: 14, s: 0.75 })}
          {Cat({ eyes: "open" })}
        </g>
      ) : (
        <g>
          <path d="M92 6 a10 10 0 1 0 9 14 a8 8 0 0 1 -9 -14 z" />
          <path d="M20 14 l0 6 M17 17 l6 0" />
          {Cloud({ x: 86, y: 18, s: 0.7 })}
          {Cat({ eyes: "closed" })}
        </g>
      );
      break;
    case "cloudy":
      scene = (
        <g>
          {Cloud({ x: 6, y: 9 })}
          {Cloud({ x: 76, y: 8, s: 0.8 })}
          {Cat({eyes: "open"})}
        </g>
      );
      break;
    case "fog": // fog drifting past
      scene = (
        <g>
          {Cat({eyes: "open"})}
          <path d="M6 70 h26 M88 70 h26 M10 82 h22 M90 82 h18 M16 101 h88" />
          <path d="M18 18 h22 M80 20 h24 M28 28 h12" />
        </g>
      );
      break;
    case "drizzle": // rain hat (sou'wester) and a few drops
      scene = (
        <g>
          {Rain({ x: [14, 26, 96, 108], y: 30 })}
          {Rain({ x: [20, 102], y: 62 })}
          {Cat({eyes: "open"})}
          <path d="M41 34 C41 12 79 12 79 34 Z" fill={PAPER} />
          <path d="M34 35 Q60 28 86 35 Q89 40 82 40" fill={PAPER} />
        </g>
      );
      break;
    case "rain": // umbrella and rain
      scene = (
        <g>
          {Rain({ x: [8, 20, 104, 114], y: 44 })}
          {Cat({ eyes: "open" })}
          <path d="M84 30 V70" />
          <path d="M78 70 Q84 64 90 70 Q84 76 78 70 Z" fill={PAPER} />
          <path d="M18 30 Q60 -4 102 30 Q95 24 88 30 Q81 24 74 30 Q67 24 60 30 Q53 24 46 30 Q39 24 32 30 Q25 24 18 30 Z" fill={PAPER} />
          <path d="M60 9 v-4" />
        </g>
      );
      break;
    case "snow": // scarf and snowflakes
      scene = (
        <g>
          {Flake({ x: 18, y: 20 })}
          {Flake({ x: 100, y: 14 })}
          {Flake({ x: 24, y: 60 })}
          {Flake({ x: 104, y: 52 })}
          {Cat({eyes: "open"})}
          <path d="M45 60 Q60 68 75 60 L75 65 Q60 73 45 65 Z" fill={INK} />
          <path d="M70 66 L74 84 M74 66 L80 82" />
        </g>
      );
      break;
    case "storm": // wide eyes, ears flat, a bolt in the cloud
      scene = (
        <g>
          {Cloud({ x: 70, y: 9 })}
          <path d="M92 31 L86 42 H93 L88 52" />
          {Cloud({ x: 4, y: 12, s: 0.7 })}
          {Cat({eyes: "wide", ears: "flat"})}
        </g>
      );
      break;
    default:
      scene = Cat({});
  }
  return (
    <svg width={width} height={height} viewBox={`0 0 ${VB_W} ${VB_H}`} fill="none" stroke={INK} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
      {scene}
    </svg>
  );
}
