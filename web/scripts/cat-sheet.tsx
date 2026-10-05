/** Contact sheet of the weather cat (all conditions), 1-bit like the panel: out/cat-sheet.png */
import { writeFileSync } from "node:fs";
import satori from "satori";
import { Resvg } from "@resvg/resvg-js";
import sharp from "sharp";
import { getFonts } from "../src/render/fonts";
import { WeatherCat } from "../src/render/weather-cat";
import type { WeatherIcon } from "../src/render/types";

const ICONS: [WeatherIcon, boolean][] = [["clear", true], ["clear-night", false], ["partly", true], ["partly", false], ["cloudy", true], ["fog", true], ["drizzle", true], ["rain", true], ["snow", true], ["storm", true]];

async function main() {
  const el = (
    <div style={{ display: "flex", flexWrap: "wrap", width: 800, height: 480, backgroundColor: "#fff", padding: 10, fontFamily: "Literata" }}>
      {ICONS.map(([i, day]) => (
        <div key={`${i}${day}`} style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 155, height: 150 }}>
          <WeatherCat icon={i} width={128} isDay={day} />
          <div style={{ display: "flex", fontSize: 14 }}>{`${i}${day ? "" : " (night)"}`}</div>
        </div>
      ))}
    </div>
  );
  const svg = await satori(el, { width: 800, height: 480, fonts: getFonts() });
  const png = new Resvg(svg).render().asPng();
  const out = await sharp(png).greyscale().threshold(190).png().toBuffer();
  writeFileSync("out/cat-sheet.png", out);
  console.log("out/cat-sheet.png");
}
main();
