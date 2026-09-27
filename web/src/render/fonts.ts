import { readFileSync } from "node:fs";
import path from "node:path";
import type { SatoriOptions } from "satori";

const FONT_DIR = path.join(process.cwd(), "assets", "fonts");

/** The design uses one family throughout: Source Serif 4. */
export const SERIF = "Source Serif 4";

let cache: SatoriOptions["fonts"] | null = null;

export function getFonts(): SatoriOptions["fonts"] {
  if (cache) return cache;
  const load = (f: string) => readFileSync(path.join(FONT_DIR, `SourceSerif4-${f}.woff`));
  cache = [
    { name: SERIF, data: load("300-normal"), weight: 300, style: "normal" },
    { name: SERIF, data: load("400-normal"), weight: 400, style: "normal" },
    { name: SERIF, data: load("500-normal"), weight: 500, style: "normal" },
    { name: SERIF, data: load("600-normal"), weight: 600, style: "normal" },
    { name: SERIF, data: load("400-italic"), weight: 400, style: "italic" },
  ];
  return cache;
}
