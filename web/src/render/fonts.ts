import { readFileSync } from "node:fs";
import path from "node:path";
import type { SatoriOptions } from "satori";

const FONT_DIR = path.join(process.cwd(), "assets", "fonts");

/**
 * One family throughout: Literata, the e-reader serif (user choice 2026-10-04, picked on the real
 * panel over Source Serif 4). Static instances at opsz 12, the sturdy small-text cut; SIL OFL 1.1.
 */
export const SERIF = "Literata";

let cache: SatoriOptions["fonts"] | null = null;

export function getFonts(): SatoriOptions["fonts"] {
  if (cache) return cache;
  const load = (f: string) => readFileSync(path.join(FONT_DIR, `Literata-${f}.ttf`));
  cache = [
    { name: SERIF, data: load("300-normal"), weight: 300, style: "normal" },
    { name: SERIF, data: load("400-normal"), weight: 400, style: "normal" },
    { name: SERIF, data: load("500-normal"), weight: 500, style: "normal" },
    { name: SERIF, data: load("600-normal"), weight: 600, style: "normal" },
    { name: SERIF, data: load("400-italic"), weight: 400, style: "italic" },
  ];
  return cache;
}
