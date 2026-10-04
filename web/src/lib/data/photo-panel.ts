import "server-only";
import { ditherToPng, PANEL_MODE } from "@/render/dither";
import { photoBox } from "@/render/pages/photo";
import { DEFAULT_PROFILE } from "@/render/profile";
import { createAdminClient } from "@/lib/supabase/admin";

/** Versioned file name: a stored panel from an older dither (1-bit `panel.png`) is redone once. */
export const PANEL_FILE = PANEL_MODE === "grey" ? "panel-g4.png" : "panel-bw.png"; // matches the live panel mode

/**
 * PRD §6: "server downscales, dithers to panel profile, stores" the result. The frame's photo
 * page is then drawn from this small bitmap in the panel's four shades instead of re-processing
 * the original (QA-63).
 */
export async function ensurePanel(p: { id: string; user_id: string; original_path: string; panel_path: string | null }): Promise<string> {
  if (p.panel_path?.endsWith(`/${PANEL_FILE}`)) return p.panel_path;
  const db = createAdminClient();
  const { data: blob } = await db.storage.from("photos").download(p.original_path);
  if (!blob) throw new Error(`original missing for ${p.id}`);
  const box = photoBox(DEFAULT_PROFILE);
  const png = await ditherToPng(Buffer.from(await blob.arrayBuffer()), box.width, box.height);
  const path = `${p.user_id}/${p.id}/${PANEL_FILE}`;
  const up = await db.storage.from("photos").upload(path, png, { contentType: "image/png", upsert: true });
  if (up.error) throw new Error(`panel upload: ${up.error.message}`);
  await db.from("photos").update({ panel_path: path }).eq("id", p.id);
  if (p.panel_path && p.panel_path !== path) await db.storage.from("photos").remove([p.panel_path]); // the old 1-bit panel
  return path;
}
