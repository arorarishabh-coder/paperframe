"use server";

import sharp, { type Metadata } from "sharp";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { captionPending } from "@/lib/data/captions";
import { ensurePanel } from "@/lib/data/photo-panel";
import { renderUser } from "@/lib/data/jobs";
import { queueRender } from "@/lib/data/queue-render";
import { attempt, requireUser, UserError } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const EXT = /^(jpg|jpeg|png|webp|heic|heif)$/;
const thumbPath = (uid: string, id: string) => `${uid}/${id}/thumb.webp`;

/**
 * Called after the browser uploaded `<uid>/<id>/original.<ext>` to Storage.
 * Verifies the image is readable (the frame renderer needs it), makes a thumbnail, records the photo.
 */
export async function addPhoto(id: string, ext: string) {
  return attempt(async () => {
    const { supabase, user } = await requireUser();
    if (typeof id !== "string" || typeof ext !== "string" || !UUID.test(id) || !EXT.test(ext)) throw new UserError("That upload doesn't look right. Try again.");
    // Never touch files of a photo that already exists (a replayed call must not delete them).
    const { data: exists } = await supabase.from("photos").select("id").eq("id", id).maybeSingle();
    if (exists) throw new UserError("That photo is already added.");
    const original = `${user.id}/${id}/original.${ext}`;
    const admin = createAdminClient();

    const { data: blob, error } = await admin.storage.from("photos").download(original);
    if (error || !blob) throw new UserError("The upload didn't finish. Try again.");
    const input = Buffer.from(await blob.arrayBuffer());

    let meta: Metadata;
    let thumb: Buffer;
    try {
      const img = sharp(input).rotate(); // honour EXIF orientation
      meta = await sharp(input).metadata();
      thumb = await img.resize(640, 640, { fit: "inside", withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
    } catch {
      await admin.storage.from("photos").remove([original]);
      throw new UserError("This photo format can't be shown on the frame. Use JPEG or PNG (iPhone: Settings → Camera → Formats → Most Compatible).");
    }
    const swapped = (meta.orientation ?? 1) >= 5; // 90° rotations swap width/height
    await admin.storage.from("photos").upload(thumbPath(user.id, id), thumb, { contentType: "image/webp", upsert: true });

    const { data: last } = await supabase.from("photos").select("position").order("position", { ascending: false }).limit(1);
    const { error: e2 } = await supabase.from("photos").insert({
      id,
      user_id: user.id,
      original_path: original,
      width: swapped ? meta.height : meta.width,
      height: swapped ? meta.width : meta.height,
      position: (last?.[0]?.position ?? -1) + 1,
    });
    if (e2) {
      await admin.storage.from("photos").remove([original, thumbPath(user.id, id)]);
      throw new UserError("Couldn't save the photo. Try again.");
    }
    // Caption it right after responding, instead of waiting for the next scheduled run.
    after(async () => {
      await ensurePanel({ id, user_id: user.id, original_path: original, panel_path: null }).catch((e) => console.error("panel after upload failed:", e));
      await captionPending(1, id).catch((e) => console.error("caption after upload failed:", e));
      await renderUser(user.id).catch((e) => console.error("render after upload failed:", e));
    });
    revalidatePath("/app/photos");
  });
}

export async function deletePhoto(id: string) {
  return attempt(async () => {
    if (typeof id !== "string" || !UUID.test(id)) throw new UserError("Invalid photo.");
    const { supabase, user } = await requireUser();
    const { data: row } = await supabase.from("photos").select("original_path, panel_path").eq("id", id).maybeSingle();
    if (!row) throw new UserError("Photo not found.");
    // storage RLS: own folder only
    await supabase.storage.from("photos").remove([row.original_path, thumbPath(user.id, id), ...(row.panel_path ? [row.panel_path] : [])]);
    const { error } = await supabase.from("photos").delete().eq("id", id);
    if (error) throw new UserError("Couldn't delete the photo. Try again.");
    queueRender(user.id);
    revalidatePath("/app/photos");
  });
}

/** Swap with the neighbour above (-1) or below (+1). */
export async function movePhoto(id: string, dir: -1 | 1) {
  return attempt(async () => {
    if (typeof id !== "string" || !UUID.test(id) || (dir !== -1 && dir !== 1)) throw new UserError("Invalid move.");
    const { supabase, user } = await requireUser();
    const { data: rows } = await supabase.from("photos").select("id, position").order("position").order("created_at");
    const list = rows ?? [];
    const i = list.findIndex((r) => r.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return;
    // Rewrite positions as 0..n-1 with the pair swapped, which also repairs any gaps or ties.
    const order = list.map((r) => r.id);
    [order[i], order[j]] = [order[j], order[i]];
    await Promise.all(order.map((pid, pos) => supabase.from("photos").update({ position: pos }).eq("id", pid)));
    queueRender(user.id);
    revalidatePath("/app/photos");
  });
}

/** Pin one photo (the frame shows only it) or unpin with null. The composite FK only allows your own photo. */
export async function pinPhoto(id: string | null) {
  return attempt(async () => {
    if (id !== null && (typeof id !== "string" || !UUID.test(id))) throw new UserError("Invalid photo.");
    const { supabase, user } = await requireUser();
    const { error } = await supabase.from("settings").update({ pinned_photo_id: id }).eq("user_id", user.id);
    if (error) throw new UserError("Couldn't pin that photo.");
    queueRender(user.id);
    revalidatePath("/app/photos");
  });
}

export async function saveCaption(id: string, caption: string, locked: boolean) {
  return attempt(async () => {
    if (typeof id !== "string" || !UUID.test(id) || typeof caption !== "string" || typeof locked !== "boolean") throw new UserError("Invalid caption.");
    const { supabase, user } = await requireUser();
    const text = caption.trim().replace(/\s+/g, " ");
    if (text.length > 120) throw new UserError("Keep captions to 120 characters so they fit on the frame.");
    const { error } = await supabase
      .from("photos")
      .update({ caption: text || null, caption_id: text ? "user" : null, caption_locked: locked && !!text })
      .eq("id", id);
    if (error) throw new UserError("Couldn't save the caption. Try again.");
    queueRender(user.id);
    revalidatePath("/app/photos");
  });
}
