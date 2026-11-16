/** Every word in lib/words.ts fits the frame page with nothing trimmed, and none repeats. */
import { WORDS, wordFor } from "../src/lib/words";
import { wordLines } from "../src/render/pages/word";
import { wrapLines } from "../src/render/components";

let bad = 0;
const seen = new Set<string>();
for (const w of WORDS) {
  if (seen.has(w.word)) { console.log("duplicate:", w.word); bad++; }
  seen.add(w.word);
  const data = { clock: { time: "", ampm: "", date: "", weekday: "", shortDate: "Wednesday, September 30" }, ...w };
  const { lines, per, size } = wordLines(data, 800, 480);
  const full = { meaning: wrapLines(w.meaning, per.meaning), example: wrapLines(w.example, per.example), origin: w.origin ? wrapLines(w.origin, per.origin) : 0 };
  for (const k of ["meaning", "example", "origin"] as const) if (full[k] > lines[k]) { console.log(`trimmed ${k}: ${w.word} (${full[k]} > ${lines[k]})`); bad++; }
  if (size < 60) console.log(`small word: ${w.word} ${size}px`);
}
const days = new Set(Array.from({ length: WORDS.length }, (_, i) => wordFor(new Date(Date.UTC(2026, 10, 15 + i)).toISOString().slice(0, 10)).word));
if (days.size !== WORDS.length) { console.log("cycle repeats early"); bad++; }
console.log(`${WORDS.length} words, ${bad} problems`);
process.exit(bad ? 1 : 0);
