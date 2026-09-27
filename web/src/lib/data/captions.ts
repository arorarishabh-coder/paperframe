import "server-only";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { createAdminClient } from "@/lib/supabase/admin";
import { captionPhoto } from "./ai";

/** Stable id for a caption's wording, so "never reuse a caption" is checked on meaning, not spacing/case. */
export const captionId = (text: string) =>
  "ai:" +
  createHash("sha1")
    // Unicode-aware (QA-84): letters/digits of any script survive; punctuation, symbols and case don't matter.
    .update(text.normalize("NFKC").toLowerCase().replace(/[\p{P}\p{S}]/gu, "").replace(/\s+/g, " ").trim())
    .digest("hex")
    .slice(0, 16);

const MAX_ATTEMPTS = 3;

/**
 * Caption photos that have none (and aren't locked). PRD §6: fits the photo, in the user's style,
 * never reusing a caption for that user; the caption_history primary key enforces it.
 */
export async function captionPending(maxPhotos = 6, onlyPhotoId?: string, userId?: string): Promise<{ captioned: number; succeeded: number; errors: string[] }> {
  const db = createAdminClient();
  // Newest first, and photos that keep failing are skipped after 3 tries (QA-72).
  let q = db
    .from("photos")
    .select("id, user_id, original_path, caption_attempts")
    .is("caption", null)
    .eq("caption_locked", false)
    .lt("caption_attempts", MAX_ATTEMPTS)
    .order("created_at", { ascending: false })
    .limit(maxPhotos);
  if (onlyPhotoId) q = q.eq("id", onlyPhotoId);
  if (userId) q = q.eq("user_id", userId);
  const { data: photos } = await q;
  const errors: string[] = [];
  let captioned = 0;

  for (const p of photos ?? []) {
    try {
      const { data: s } = await db.from("settings").select("quote_style, ai_tone").eq("user_id", p.user_id).single();
      const { data: blob } = await db.storage.from("photos").download(p.original_path);
      if (!blob) throw new Error("original missing");
      // A small JPEG is plenty to understand the scene, and keeps the request cheap.
      const jpeg = await sharp(Buffer.from(await blob.arrayBuffer())).rotate().resize(768, 768, { fit: "inside" }).jpeg({ quality: 80 }).toBuffer();
      const { data: recent } = await db.from("caption_history").select("caption").eq("user_id", p.user_id).order("used_at", { ascending: false }).limit(30);
      const avoid = (recent ?? []).map((r) => r.caption);

      let done = false;
      for (let attempt = 0; attempt < 3; attempt++) {
        const out = await captionPhoto(jpeg.toString("base64"), s?.quote_style ?? "mixed", s?.ai_tone ?? "warm", avoid);
        const id = captionId(out.caption);
        const { error } = await db.from("caption_history").insert({ user_id: p.user_id, caption_id: id, photo_id: p.id, caption: out.caption });
        if (error?.code === "23505") {
          avoid.unshift(out.caption); // already used for this user: ask again, naming it
          continue;
        }
        if (error) throw new Error(error.message);
        // Only fill it if the user hasn't written or locked one meanwhile.
        await db.from("photos").update({ caption: out.caption, caption_id: id, subject: out.subject }).eq("id", p.id).is("caption", null).eq("caption_locked", false);
        captioned++;
        done = true;
        break;
      }
      if (!done) throw new Error("no unused caption after 3 tries");
    } catch (e) {
      errors.push(`${p.id}: ${(e as Error).message}`);
      await db.from("photos").update({ caption_attempts: (p.caption_attempts ?? 0) + 1, caption_error: (e as Error).message.slice(0, 300) }).eq("id", p.id);
    }
  }
  return { captioned, succeeded: captioned, errors };
}
