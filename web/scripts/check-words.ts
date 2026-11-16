/**
 * The learning lists fit their frame pages with nothing trimmed, and nothing repeats:
 * words (lib/words.ts), idioms (lib/idioms.ts) and poems (lib/poems-data.ts).
 */
import { WORDS, newWordsFor, wordSetFor, NEW_PER_DAY } from "../src/lib/words";
import { IDIOMS, idiomSetFor } from "../src/lib/idioms";
import { POEMS } from "../src/lib/poems-data";
import { poemFor } from "../src/lib/poems";
import { wordLines } from "../src/render/pages/word";
import { idiomLines } from "../src/render/pages/idiom";
import { poemSize, titleSize } from "../src/render/pages/poem";
import { textWidth, wrapLines } from "../src/render/components";

const clock = { time: "", ampm: "", date: "", weekday: "", shortDate: "Wednesday, September 30" };
const day = (i: number) => new Date(Date.UTC(2026, 10, 16 + i)).toISOString().slice(0, 10);
let bad = 0;
const fail = (m: string) => {
  console.log(m);
  bad++;
};

// ---- words
const seen = new Set<string>();
for (const w of WORDS) {
  if (seen.has(w.word)) fail(`duplicate word: ${w.word}`);
  seen.add(w.word);
  const data = { clock, ...w, tag: { label: "From 3 days ago", n: 20, of: 20 } };
  const { lines, per, size } = wordLines(data, 800, 480);
  const full = { meaning: wrapLines(w.meaning, per.meaning), example: wrapLines(w.example, per.example), origin: w.origin ? wrapLines(w.origin, per.origin) : 0 };
  for (const k of ["meaning", "example", "origin"] as const) if (full[k] > lines[k]) fail(`trimmed ${k}: ${w.word} (${full[k]} > ${lines[k]})`);
  if (size < 60) console.log(`small word: ${w.word} ${size}px`);
}
const cycle = Math.ceil(WORDS.length / NEW_PER_DAY);
const firstSeen = new Set(Array.from({ length: cycle }, (_, i) => newWordsFor(day(i)).map((w) => w.word)).flat());
if (firstSeen.size !== WORDS.length) fail(`words: ${WORDS.length - firstSeen.size} never come up as new in a ${cycle}-day cycle`);
for (let i = 0; i < 60; i++) {
  const set = wordSetFor(day(i)).map((c) => c.word.word);
  if (new Set(set).size !== set.length) fail(`word set repeats a word on ${day(i)}`);
}

// ---- idioms
const seenI = new Set<string>();
for (const d of IDIOMS) {
  if (seenI.has(d.idiom)) fail(`duplicate idiom: ${d.idiom}`);
  seenI.add(d.idiom);
  const data = { clock, ...d, tag: { label: "From yesterday", n: 4, of: 4 } };
  const { lines, per, head } = idiomLines(data, 800, 480);
  if (head > 2) fail(`idiom over two lines: ${d.idiom}`);
  const full = { meaning: wrapLines(d.meaning, per.meaning), example: wrapLines(d.example, per.example), origin: d.origin ? wrapLines(d.origin, per.origin) : 0 };
  for (const k of ["meaning", "example", "origin"] as const) if (full[k] > lines[k]) fail(`trimmed idiom ${k}: ${d.idiom} (${full[k]} > ${lines[k]})`);
}
for (let i = 0; i < 10; i++) if (new Set(idiomSetFor(day(i)).map((c) => c.idiom.idiom)).size !== 4) fail(`idiom set repeats on ${day(i)}`);

// ---- poems
const seenP = new Set<string>();
for (const p of POEMS) {
  const k = `${p.author}|${p.title}`;
  if (seenP.has(k)) fail(`duplicate poem: ${k}`);
  seenP.add(k);
  const size = poemSize(p.lines, 800, 480);
  if (!size) fail(`poem doesn't fit: ${k}`);
  const t = titleSize(p.title, p.author, 800);
  if (textWidth(p.title) * t * 0.55 + 14 + textWidth(p.author) * 17 * 0.55 > 728) fail(`poem title too long: ${k}`);
}
const year = new Set(Array.from({ length: 365 }, (_, i) => poemFor(day(i)).title));
console.log(`${WORDS.length} words, ${IDIOMS.length} idioms, ${POEMS.length} poems (${year.size} different in a year), ${bad} problems`);
process.exit(bad ? 1 : 0);
