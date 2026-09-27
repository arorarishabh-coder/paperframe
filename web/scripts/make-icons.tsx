/** Generate PWA icons (public/icons/*) with the panel's own renderer and font. Run: npm run icons */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import satori from "satori";
import { Resvg } from "@resvg/resvg-js";
import sharp from "sharp";
import { getFonts, SERIF } from "../src/render/fonts";

const PAPER = "#ecebe7";
const INK = "#111111";

/** A small e-ink frame: dark bezel, white glass, a serif P over a hairline. `inset` keeps maskable icons in the safe zone. */
function Icon({ size, inset, rounded }: { size: number; inset: number; rounded: boolean }) {
  const frame = size - inset * 2;
  const bezel = Math.round(frame * 0.07);
  return (
    <div style={{ display: "flex", width: size, height: size, alignItems: "center", justifyContent: "center", backgroundColor: PAPER, borderRadius: rounded ? size * 0.2 : 0 }}>
      <div style={{ display: "flex", width: frame, height: frame * 0.82, backgroundColor: "#1c1c1c", borderRadius: frame * 0.06, padding: bezel }}>
        <div style={{ display: "flex", flex: 1, flexDirection: "column", alignItems: "center", justifyContent: "center", backgroundColor: "#ffffff" }}>
          <div style={{ display: "flex", fontFamily: SERIF, fontWeight: 500, fontSize: frame * 0.44, lineHeight: 1, color: INK }}>P</div>
          <div style={{ display: "flex", width: frame * 0.42, height: Math.max(2, frame * 0.012), backgroundColor: INK, marginTop: frame * 0.04 }} />
        </div>
      </div>
    </div>
  );
}

async function png(size: number, inset: number, rounded = false): Promise<Buffer> {
  const svg = await satori(<Icon size={1024} inset={(inset * 1024) / size} rounded={rounded} />, { width: 1024, height: 1024, fonts: getFonts() });
  const big = new Resvg(svg, { fitTo: { mode: "original" } }).render().asPng();
  return sharp(big).resize(size, size).png().toBuffer();
}

async function main() {
  const out = path.join(process.cwd(), "public", "icons");
  mkdirSync(out, { recursive: true });
  const files: [string, Buffer][] = [
    ["icon-192.png", await png(192, 12)],
    ["icon-512.png", await png(512, 32)],
    ["maskable-512.png", await png(512, 80)], // content inside the 80% safe zone
    ["apple-touch-icon.png", await png(180, 12)],
  ];
  for (const [name, buf] of files) {
    writeFileSync(path.join(out, name), buf);
    console.log(name, buf.length, "B");
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
