import sharp from "sharp";

/** In-place Floyd–Steinberg to pure 0/255 on a single-channel buffer. */
export function floydSteinberg(px: Uint8Array, width: number, height: number): Uint8Array {
  const buf = new Float32Array(px);
  const out = new Uint8Array(px.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const old = buf[i];
      const v = old < 128 ? 0 : 255;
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
 * Crop/scale a photo to an exact box and dither it to 1-bit.
 * Returns a PNG data URI whose pixels are exactly 0 or 255, so the final
 * page threshold leaves it untouched.
 */
export async function prepareImage(input: Buffer, width: number, height: number): Promise<string> {
  return pngDataUri(await ditherToPng(input, width, height));
}

export const pngDataUri = (png: Buffer) => `data:image/png;base64,${png.toString("base64")}`;

/** Crop/scale/dither a photo to an exact box; returns a strict 0/255 PNG (stored once per photo). */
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

/** Final pass: flatten a rendered page to a 2-colour PNG. */
export async function toOneBit(png: Buffer, threshold = 190): Promise<Buffer> {
  return sharp(png)
    .flatten({ background: "#ffffff" })
    .grayscale()
    .threshold(threshold)
    .png({ palette: true, colours: 2, dither: 0, compressionLevel: 9 })
    .toBuffer();
}
