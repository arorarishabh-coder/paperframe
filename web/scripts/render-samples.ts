/** Render every page from fixtures to out/*.png for visual QA. */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { renderPage } from "../src/render";
import { sampleInputs, stressInputs } from "../src/render/fixtures";

async function main() {
  const out = path.join(process.cwd(), "out");
  mkdirSync(out, { recursive: true });
  const inputs = process.argv.includes("--stress") ? { ...sampleInputs(), ...stressInputs() } : sampleInputs();
  // `--only=word,meds`: just the samples whose names contain one of these.
  const only = process.argv.find((a) => a.startsWith("--only="))?.slice(7).split(",").filter(Boolean);
  for (const [name, input] of Object.entries(inputs)) {
    if (only && !only.some((o) => name.includes(o))) continue;
    const t = Date.now();
    const { png, etag } = await renderPage(input);
    writeFileSync(path.join(out, `${name}.png`), png);
    console.log(`${name.padEnd(17)} ${String(png.length).padStart(7)} B  ${etag.slice(0, 8)}  ${Date.now() - t} ms`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
