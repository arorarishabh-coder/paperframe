/**
 * Render a story through the frame's own renderer (1-bit, as on the panel), plus a contact sheet:
 *   npx tsx --tsconfig tsconfig.scripts.json scripts/story/plum.tsx [storyId]  →  out/story/
 */
import { mkdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";
import { renderPage } from "../../src/render";
import { STORIES } from "../../src/render/story";

async function main() {
  const id = process.argv[2] ?? "plum";
  const story = STORIES[id];
  if (!story) throw new Error(`no story "${id}"`);
  mkdirSync("out/story", { recursive: true });
  const thumbs: Buffer[] = [];
  for (let page = 0; page < story.pages.length; page++) {
    const { png } = await renderPage({ type: "story", data: { storyId: id, page } });
    writeFileSync(`out/story/${id}-${String(page).padStart(2, "0")}.png`, png);
    thumbs.push(await sharp(png).resize(400, 240).png().toBuffer());
  }
  const cols = 3;
  const rows = Math.ceil(thumbs.length / cols);
  const sheet = sharp({ create: { width: cols * 410, height: rows * 250, channels: 3, background: "#ccc" } }).composite(
    thumbs.map((t, i) => ({ input: t, left: (i % cols) * 410 + 5, top: Math.floor(i / cols) * 250 + 5 })),
  );
  writeFileSync(`out/story/${id}-sheet.png`, await sheet.png().toBuffer());
  console.log(`${story.pages.length} pages → out/story/`);
}
main();
