import { requirePageUser } from "@/lib/auth";
import { ensureSettings } from "@/lib/settings";
import { PhotoGrid, type PhotoItem } from "./photo-grid";
import { Uploader } from "./uploader";
import ui from "../ui.module.css";

export const metadata = { title: "Photos · Paperframe" };

export default async function PhotosPage() {
  const { supabase, user } = await requirePageUser();
  const settings = await ensureSettings(user.id);
  const { data: rows } = await supabase
    .from("photos")
    .select("id, caption, caption_locked, width, height")
    .order("position")
    .order("created_at");
  const photos = rows ?? [];

  // Thumbnails are private: short-lived signed URLs, issued through this user's session (storage RLS).
  const { data: signed } = photos.length
    ? await supabase.storage.from("photos").createSignedUrls(photos.map((p) => `${user.id}/${p.id}/thumb.webp`), 3600)
    : { data: [] };
  const items: PhotoItem[] = photos.map((p, i) => ({ ...p, thumb: signed?.[i]?.signedUrl ?? null }));
  const minutes = Math.round(settings.photo_interval_sec / 60);

  return (
    <div className={ui.page}>
      <section>
        <h1 className={ui.title}>Photos</h1>
        <p className={ui.lede}>
          {settings.pinned_photo_id
            ? "One photo is pinned, so the frame shows only that one."
            : `The frame shows one photo at a time, in this order, changing every ${minutes} minute${minutes === 1 ? "" : "s"}.`}{" "}
          Photos are shown in black and white, so strong light and clear subjects work best. Your photos reach the frame once live pages are switched on (next build step); until then it shows sample pages.
        </p>
      </section>
      <Uploader userId={user.id} />
      <PhotoGrid photos={items} pinnedId={settings.pinned_photo_id} />
    </div>
  );
}
