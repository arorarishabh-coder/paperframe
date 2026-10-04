import sharp from "sharp";

/**
 * Panel output mode. "bw" (1-bit) is live: the frame changes pages with quiet partial refreshes.
 * "grey" uses the panel's 4-grey mode (smoother text) but every page change becomes a multi-flash
 * full refresh, which the user rejected on 2026-10-04; it stays available for a future flash-free
 * grey transition, but only after the user approves it on the glass.
 */
export const PANEL_MODE = "bw" as "bw" | "grey";
/** The panel's four shades in 4-grey mode (Waveshare 7.5" V2): black, dark grey, light grey, white. */
export const GREY_LEVELS = [0x00, 0x80, 0xc0, 0xff] as const;
export const PANEL_LEVELS: readonly number[] = PANEL_MODE === "grey" ? GREY_LEVELS : [0x00, 0xff];
/** 1-bit cut for anti-aliased text: 190 keeps thin serif strokes (verified 2026-10-03). */
const BW_THRESHOLD = 190;

const nearestLevel = (v: number, levels: readonly number[]) => levels.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));

/** Floyd–Steinberg on a single-channel buffer, onto the given shades (default: the panel's four). */
export function floydSteinberg(px: Uint8Array, width: number, height: number, levels: readonly number[] = PANEL_LEVELS): Uint8Array {
  const buf = new Float32Array(px);
  const out = new Uint8Array(px.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const old = buf[i];
      const v = nearestLevel(Math.min(255, Math.max(0, old)), levels);
      out[i] = v;
      const err = old - v;
      if (x + 1 < width) buf[i + 1] += (err * 7) / 16;
      if (y + 1 < height) {
        if (x > 0) buf[i + width - 1] += (err * 3) / 16;
        buf[i + width] += (err * 5) / 16;
        if (x + 1 < width) buf[i + width + 1] += err / 16;
      }
    }
  }
  return out;
}

/**
 * Crop/scale a photo to an exact box and dither it to the panel's four shades.
 * Returns a PNG data URI whose pixels are already panel shades, so the final snap leaves it untouched.
 */
export async function prepareImage(input: Buffer, width: number, height: number): Promise<string> {
  return pngDataUri(await ditherToPng(input, width, height));
}

export const pngDataUri = (png: Buffer) => `data:image/png;base64,${png.toString("base64")}`;

/** Crop/scale/dither a photo to an exact box in the panel's four shades (stored once per photo). */
export async function ditherToPng(input: Buffer, width: number, height: number): Promise<Buffer> {
  const { data } = await sharp(input)
    .rotate() // honour EXIF orientation
    .resize(width, height, { fit: "cover", position: sharp.strategy.attention })
    .grayscale()
    .normalise({ lower: 2, upper: 98 })
    .gamma(1.2) // e-ink crushes shadows; lift midtones before dithering
    .raw()
    .toBuffer({ resolveWithObject: true });

  const dithered = floydSteinberg(new Uint8Array(data), width, height);
  return sharp(Buffer.from(dithered), { raw: { width, height, channels: 1 } })
    .png({ compressionLevel: 9 })
    .toBuffer();
}

const NEAREST = Uint8Array.from({ length: 256 }, (_, v) =>
  PANEL_MODE === "grey" ? GREY_LEVELS.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a)) : v >= BW_THRESHOLD ? 0xff : 0x00,
);

/**
 * Final pass: flatten a rendered page to the panel's four shades (8-bit greyscale PNG).
 * Anti-aliased text edges land on the two greys, which is what makes text read smoothly on the
 * glass (user's on-panel test 2026-10-04). Photos and dot-pattern tones are already 0/255 and pass through.
 */
export async function toPanelLevels(png: Buffer): Promise<Buffer> {
  const { data, info } = await sharp(png).flatten({ background: "#ffffff" }).grayscale().raw().toBuffer({ resolveWithObject: true });
  const out = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i++) out[i] = NEAREST[data[i]];
  return sharp(Buffer.from(out), { raw: { width: info.width, height: info.height, channels: 1 } })
    .png({ compressionLevel: 9 })
    .toBuffer();
}
