import type { ReactNode } from "react";

/**
 * Routine step pictures (2026-10-07): big friendly outline icons a small child can "read" without
 * words, in the story/weather-cat drawing language. 48×48 box, round caps, a few solid details.
 * Plain SVG returned by functions (satori: no components inside <svg>).
 */
const INK = "#000";
const PAPER = "#fff";

export type RoutineIcon =
  | "sun" | "potty" | "wash" | "teeth" | "dress" | "breakfast" | "shoes" | "backpack"
  | "bath" | "pyjamas" | "tidy" | "story" | "bed" | "hair" | "water";

const g = (children: ReactNode) => <g>{children}</g>;

export const ROUTINE_ICONS: Record<RoutineIcon, { label: string; draw: (k: string, p: string) => ReactNode }> = {
  sun: {
    label: "Wake up",
    draw: (k: string, p: string) =>
      g(
        <>
          <circle cx="24" cy="24" r="9" fill={p} />
          <path d="M24 6v5 M24 37v5 M6 24h5 M37 24h5 M11.3 11.3l3.5 3.5 M33.2 33.2l3.5 3.5 M11.3 36.7l3.5-3.5 M33.2 14.8l3.5-3.5" />
          <path d="M20 22.5q1.5-2 3 0 M25 22.5q1.5-2 3 0 M20 27q4 4 8 0" />
        </>,
      ),
  },
  potty: {
    label: "Potty",
    draw: (k: string, p: string) =>
      g(
        <>
          <rect x="13" y="6" width="22" height="11" rx="2" fill={p} />
          <path d="M9 20 H39 Q38 33 24 33 Q10 33 9 20 Z" fill={p} />
          <path d="M18 33 L16 42 H32 L30 33" fill={p} />
          <path d="M28 10 h3" />
        </>,
      ),
  },
  wash: {
    label: "Wash hands",
    draw: (k: string) =>
      g(
        <>
          <path d="M8 12 H26 Q32 12 32 18 V21" strokeWidth={4.5} />
          <path d="M16 12 V7 M12 7 H20" />
          <path d="M32 27 q-3 4 0 6 q3 -2 0 -6 z M26 33 q-2.5 3.5 0 5 q2.5 -1.5 0 -5 z M37 34 q-2.5 3.5 0 5 q2.5 -1.5 0 -5 z" fill={k} />
        </>,
      ),
  },
  teeth: {
    label: "Brush teeth",
    draw: (k: string, p: string) =>
      g(
        <>
          <path d="M8 40 L30 18" strokeWidth={4} />
          <rect x="27" y="9" width="14" height="8" rx="2" transform="rotate(-45 34 13)" fill={p} />
          <path d="M30.5 8.5 l-2 -3 M34 5 l-1.5 -3 M37.5 8.5 l2 -3 M40.5 12 l3 -1.5" />
          <path d="M10 14 q0 -6 5 -6 q2 0 3 1.5 q1 -1.5 3 -1.5 q5 0 5 6 q0 5 -2 10 q-1 2 -2 0 l-1.5 -4 q-1 -2 -2 0 l-1.5 4 q-1 2 -2 0 q-2 -5 -2 -10 z" fill={p} />
        </>,
      ),
  },
  dress: {
    label: "Get dressed",
    draw: (k: string, p: string) =>
      g(
        <>
          <path d="M17 7 L6 13 L10 21 L14 19 V41 H34 V19 L38 21 L42 13 L31 7 Q24 13 17 7 Z" fill={p} />
          <path d="M21 27 h6" />
        </>,
      ),
  },
  breakfast: {
    label: "Breakfast",
    draw: (k: string, p: string) =>
      g(
        <>
          <path d="M6 24 H42 Q41 40 24 40 Q7 40 6 24 Z" fill={p} />
          <path d="M18 40 V43 H30 V40" />
          <path d="M30 22 L42 8" strokeWidth={3} />
          <path d="M16 18 q-2 -3 0 -6 q2 -3 0 -6 M24 18 q-2 -3 0 -6 q2 -3 0 -6" />
        </>,
      ),
  },
  shoes: {
    label: "Shoes on",
    draw: (k: string, p: string) =>
      g(
        <>
          <path d="M5 34 V22 Q5 18 9 18 H15 Q18 26 26 27 L38 29 Q43 30 43 35 V37 H5 Z" fill={p} />
          <path d="M5 37 H43" strokeWidth={4} />
          <path d="M16 22 l3 -2 M19 25 l3 -2 M22 27 l3 -2" />
        </>,
      ),
  },
  backpack: {
    label: "Backpack",
    draw: (k: string, p: string) =>
      g(
        <>
          <path d="M19 9 Q19 4 24 4 Q29 4 29 9" />
          <rect x="11" y="9" width="26" height="33" rx="7" fill={p} />
          <rect x="16" y="26" width="16" height="11" rx="2" fill={p} />
          <path d="M16 30 H32" />
        </>,
      ),
  },
  bath: {
    label: "Bath time",
    draw: (k: string, p: string) =>
      g(
        <>
          <path d="M4 24 H44 V28 Q44 38 34 38 H14 Q4 38 4 28 Z" fill={p} />
          <path d="M12 38 l-2 5 M36 38 l2 5" />
          <path d="M8 24 V10 Q8 6 12 6 Q16 6 16 10" />
          <circle cx="22" cy="18" r="3.5" fill={p} />
          <circle cx="30" cy="15" r="4.5" fill={p} />
          <circle cx="37" cy="19" r="3" fill={p} />
        </>,
      ),
  },
  pyjamas: {
    label: "Pyjamas",
    draw: (k: string, p: string) =>
      g(
        <>
          <path d="M17 7 L6 13 L10 21 L14 19 V41 H34 V19 L38 21 L42 13 L31 7 Q24 13 17 7 Z" fill={p} />
          <path d="M27 21 a6 6 0 1 0 4 9 a5 5 0 0 1 -4 -9 z" fill={k} />
          <path d="M19 26 l0 4 M17 28 l4 0 M20 35 l0 3 M18.5 36.5 l3 0" />
        </>,
      ),
  },
  tidy: {
    label: "Tidy toys",
    draw: (k: string, p: string) =>
      g(
        <>
          <circle cx="16" cy="15" r="7" fill={p} />
          <path d="M10 13 q6 3 12 0" />
          <path d="M25 21 L31 8 L37 21 Z" fill={p} />
          <path d="M27.5 16 H34.5" />
          <path d="M6 22 H42 L39 42 H9 Z" fill={p} />
          <path d="M16 30 H32" />
        </>,
      ),
  },
  story: {
    label: "Story time",
    draw: (k: string, p: string) =>
      g(
        <>
          <path d="M24 12 Q15 7 5 9 V38 Q15 36 24 41 Q33 36 43 38 V9 Q33 7 24 12 Z" fill={p} />
          <path d="M24 12 V41" />
          <path d="M10 17 q5 -1 9 1 M10 23 q5 -1 9 1 M29 18 q5 -2 9 -1 M29 24 q5 -2 9 -1" />
        </>,
      ),
  },
  bed: {
    label: "Bed",
    draw: (k: string, p: string) =>
      g(
        <>
          <path d="M4 42 V16 M44 42 V30" strokeWidth={3} />
          <path d="M4 34 H44" />
          <rect x="7" y="22" width="11" height="7" rx="3" fill={p} />
          <path d="M18 34 V26 Q18 23 21 23 H40 Q44 23 44 27 V34" fill={p} />
          <path d="M33 9 h6 l-6 7 h6" />
          <path d="M26 5 h4 l-4 4 h4" />
        </>,
      ),
  },
  hair: {
    label: "Brush hair",
    draw: (k: string, p: string) =>
      g(
        <>
          <path d="M10 42 L22 26" strokeWidth={4.5} />
          <ellipse cx="30" cy="16" rx="13" ry="9" transform="rotate(-40 30 16)" fill={p} />
          <path d="M23 13 l-3 -3 M27 10 l-3 -3 M31 8 l-2 -3.5 M26 18 l-3 -3 M30 15 l-3 -3 M34 12 l-2 -3.5 M30 21 l-3 -3 M34 18 l-3 -3 M37 15 l-2 -3.5" />
        </>,
      ),
  },
  water: {
    label: "Drink water",
    draw: (k: string, p: string) =>
      g(
        <>
          <path d="M12 12 H36 L33 42 H15 Z" fill={p} />
          <path d="M13.5 22 H34.5" />
          <path d="M27 18 L30 5 H35" />
          <path d="M20 30 q2 -2 4 0 q2 2 4 0" />
        </>,
      ),
  },
};

export const ROUTINE_ICON_IDS = Object.keys(ROUTINE_ICONS) as RoutineIcon[];
export const isRoutineIcon = (v: unknown): v is RoutineIcon => typeof v === "string" && Object.hasOwn(ROUTINE_ICONS, v);

/** One step picture at `size` px, stroke scaled to ~3 px on the panel. */
export function RoutineGlyph({ icon, size, ink = INK, paper = PAPER }: { icon: RoutineIcon; size: number; ink?: string; paper?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48">
      <g fill="none" stroke={ink} strokeWidth={(3 * 48) / size} strokeLinecap="round" strokeLinejoin="round">
        {ROUTINE_ICONS[icon].draw(ink, paper)}
      </g>
    </svg>
  );
}
