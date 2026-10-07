import "server-only";
import { renderPage } from "@/render";
import type { PageType } from "@/render/types";
import type { Settings } from "@/lib/settings";
import { createAdminClient } from "@/lib/supabase/admin";
import { pageItems } from "@/lib/data/inputs";

const BUCKET = "renders";

export type RenderedItem = { page: PageType; item_id: string; etag: string; image_path: string };

/**
 * Bring this user's frame bitmaps up to date for the given pages: draw items whose data
 * fingerprint changed, reuse the rest, and remove bitmaps for items that no longer exist.
 * Returns the current items in page order.
 */
export async function ensureRendered(settings: Settings, requested: PageType[]): Promise<RenderedItem[]> {
  // The routine chart isn't in the settings rotation: it is drawn whenever a routine is on (first).
  const pages: PageType[] = requested.includes("routine") ? requested : ["routine", ...requested];
  const db = createAdminClient();
  const uid = settings.user_id;
  const wanted = (await pageItems(settings)).filter((i) => pages.includes(i.page));
  const { data: existing } = await db.from("rendered_pages").select("page, item_id, etag, image_path, input_hash").eq("user_id", uid);
  const have = new Map((existing ?? []).map((r) => [`${r.page}/${r.item_id}`, r]));

  const out: RenderedItem[] = [];
  for (const page of pages) {
    for (const item of wanted.filter((w) => w.page === page)) {
      const cur = have.get(`${page}/${item.item_id}`);
      if (cur && cur.input_hash === item.hash) {
        out.push({ page, item_id: item.item_id, etag: cur.etag, image_path: cur.image_path });
        continue;
      }
      try {
        const { png, etag } = await renderPage(await item.build());
        const image_path = `${uid}/${page}/${item.item_id}.png`;
        const up = await db.storage.from(BUCKET).upload(image_path, png, { contentType: "image/png", upsert: true });
        if (up.error) throw new Error(`upload ${image_path}: ${up.error.message}`);
        const { error } = await db
          .from("rendered_pages")
          .upsert({ user_id: uid, page, item_id: item.item_id, image_path, etag, input_hash: item.hash, dirty: false, rendered_at: new Date().toISOString() }, { onConflict: "user_id,page,item_id" });
        if (error) throw new Error(`rendered_pages ${page}/${item.item_id}: ${error.message}`);
        out.push({ page, item_id: item.item_id, etag, image_path });
      } catch (e) {
        // Keep showing the previous bitmap rather than dropping the item.
        console.error("render failed:", page, item.item_id, (e as Error).message);
        if (cur) out.push({ page, item_id: item.item_id, etag: cur.etag, image_path: cur.image_path });
      }
    }
  }

  // Items that no longer exist (deleted photo, fewer news screens, page switched off): remove.
  const keep = new Set(out.map((o) => `${o.page}/${o.item_id}`));
  // Story-time pages are managed by lib/story.ts (rendered once when a story starts), never here.
  const stale = (existing ?? []).filter((r) => !keep.has(`${r.page}/${r.item_id}`) && r.page !== "story");
  if (stale.length) {
    await db.storage.from(BUCKET).remove(stale.map((r) => r.image_path));
    for (const r of stale) await db.from("rendered_pages").delete().eq("user_id", uid).eq("page", r.page).eq("item_id", r.item_id);
  }
  return out;
}

export async function readRender(imagePath: string): Promise<Buffer | null> {
  const { data, error } = await createAdminClient().storage.from(BUCKET).download(imagePath);
  if (error || !data) return null;
  return Buffer.from(await data.arrayBuffer());
}
