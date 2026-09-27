import "server-only";
import { renderPage, type RenderInput } from "@/render";
import { sampleInputs } from "@/render/fixtures";
import type { PageType } from "@/render/types";
import { createAdminClient } from "@/lib/supabase/admin";

const BUCKET = "renders";

export type RenderedItem = { page: PageType; item_id: string; etag: string; image_path: string };

/**
 * Items per page. INTERIM (until Phase 3 live data): every user's pages are rendered from the
 * sample fixtures, so the device loop works end to end. Phase 3 swaps this for per-user inputs
 * (weather for their city, their holdings, their photos) and marks rows dirty on data change.
 */
function inputsFor(page: PageType): { item_id: string; input: RenderInput }[] {
  const samples = sampleInputs();
  const ids: Record<PageType, string[]> = {
    home: ["home"],
    weather: ["weather"],
    photos: ["photos", "photos-landscape"],
    portfolio: ["portfolio"],
    news: ["news"],
  };
  return ids[page].map((id) => ({ item_id: id, input: samples[id] }));
}

/** Make sure every item of the given pages has a current bitmap in storage; returns them in order. */
export async function ensureRendered(userId: string, pages: PageType[]): Promise<RenderedItem[]> {
  const db = createAdminClient();
  const { data: existing } = await db.from("rendered_pages").select("page, item_id, etag, image_path, dirty").eq("user_id", userId);
  const have = new Map((existing ?? []).map((r) => [`${r.page}/${r.item_id}`, r]));

  const out: RenderedItem[] = [];
  for (const page of pages) {
    for (const { item_id, input } of inputsFor(page)) {
      const cur = have.get(`${page}/${item_id}`);
      if (cur && !cur.dirty) {
        out.push({ page, item_id, etag: cur.etag, image_path: cur.image_path });
        continue;
      }
      const { png, etag } = await renderPage(input);
      const image_path = `${userId}/${page}/${item_id}.png`;
      const up = await db.storage.from(BUCKET).upload(image_path, png, { contentType: "image/png", upsert: true });
      if (up.error) throw new Error(`upload ${image_path}: ${up.error.message}`);
      const row = { user_id: userId, page, item_id, image_path, etag, dirty: false, rendered_at: new Date().toISOString() };
      const { error } = await db.from("rendered_pages").upsert(row, { onConflict: "user_id,page,item_id" });
      if (error) throw new Error(`rendered_pages ${page}/${item_id}: ${error.message}`);
      out.push({ page, item_id, etag, image_path });
    }
  }
  return out;
}

export async function readRender(imagePath: string): Promise<Buffer | null> {
  const { data, error } = await createAdminClient().storage.from(BUCKET).download(imagePath);
  if (error || !data) return null;
  return Buffer.from(await data.arrayBuffer());
}
