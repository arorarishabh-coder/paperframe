import "server-only";
import sharp from "sharp";
import { DOODLE_H, DOODLE_MAX_CHARS, DOODLE_W } from "./notes-text";
import { createAdminClient } from "./supabase/admin";

export class DoodleError extends Error {}

/**
 * A drawing from the pad (PNG data URL) → a clean black-on-white PNG at the pad size. Anything that
 * isn't a PNG of exactly that size is refused, so the server never decodes arbitrary images.
 * Returns null for "no drawing".
 */
export async function cleanDoodle(dataUrl: unknown): Promise<Buffer | null> {
  if (dataUrl == null || dataUrl === "") return null;
  if (typeof dataUrl !== "string" || dataUrl.length > DOODLE_MAX_CHARS || !dataUrl.startsWith("data:image/png;base64,")) throw new DoodleError("That drawing couldn't be read. Try again.");
  const raw = Buffer.from(dataUrl.slice("data:image/png;base64,".length), "base64");
  let img;
  try {
    img = sharp(raw, { limitInputPixels: DOODLE_W * DOODLE_H });
    const meta = await img.metadata();
    if (meta.format !== "png" || meta.width !== DOODLE_W || meta.height !== DOODLE_H) throw new Error("size");
  } catch {
    throw new DoodleError("That drawing couldn't be read. Try again.");
  }
  const { data, info } = await img.flatten({ background: "#ffffff" }).greyscale().threshold(160).raw().toBuffer({ resolveWithObject: true });
  let ink = 0;
  for (let i = 0; i < data.length; i += info.channels) if (data[i] === 0) ink++;
  if (ink < 40) return null; // a stray tap isn't a drawing
  return sharp(data, { raw: info }).png({ palette: true, colours: 2, compressionLevel: 9 }).toBuffer();
}

export const doodlePath = (userId: string, noteId: string) => `${userId}/doodles/${noteId}.png`;
/** The only shape a doodle path can have (also enforced in the database, 0022). */
const PATH_RE = /^[0-9a-f-]{36}\/doodles\/[0-9a-f-]{36}\.png$/;
const MAX_FILE = 200_000; // our re-encodes are a few KB; a user could replace the file in their own folder

export async function storeDoodle(path: string, png: Buffer) {
  const { error } = await createAdminClient().storage.from("photos").upload(path, png, { contentType: "image/png", upsert: true });
  if (error) throw new Error(`doodle upload: ${error.message}`);
}

export async function deleteDoodles(paths: (string | null | undefined)[]) {
  const list = paths.filter((p): p is string => !!p && PATH_RE.test(p));
  if (list.length) await createAdminClient().storage.from("photos").remove(list);
}

/**
 * A stored drawing, re-checked before it reaches the renderer: owners can overwrite files in their own
 * storage folder, so size and shape are verified again (no decompression bombs). Retries once.
 */
export async function loadDoodle(path: string): Promise<Buffer | null> {
  if (!PATH_RE.test(path)) return null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const { data } = await createAdminClient().storage.from("photos").download(path);
    if (!data) continue;
    if (data.size > MAX_FILE) return null;
    const buf = Buffer.from(await data.arrayBuffer());
    try {
      const meta = await sharp(buf, { limitInputPixels: DOODLE_W * DOODLE_H }).metadata();
      return meta.format === "png" && meta.width === DOODLE_W && meta.height === DOODLE_H ? buf : null;
    } catch {
      return null;
    }
  }
  return null;
}
