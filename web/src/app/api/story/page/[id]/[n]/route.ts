import { createClient } from "@/lib/supabase/server";
import { isAllowed } from "@/lib/access";
import { readRender } from "@/lib/device/render-store";
import { createAdminClient } from "@/lib/supabase/admin";
import { renderPage } from "@/render";
import { storyById } from "@/render/story";

export const runtime = "nodejs";

/**
 * One page of a story exactly as the frame draws it (library covers, "Read here"). The page already
 * drawn for this account's frame is reused when there is one; URLs carry the art version, so the
 * browser may keep a copy for good.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; n: string }> }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !(await isAllowed(user.email))) return new Response(null, { status: 401 });
  const { id, n } = await params;
  const story = storyById(id);
  const page = Number(n);
  if (!story || !Number.isInteger(page) || page < 0 || page >= story.pages.length) return new Response(null, { status: 404 });
  const { data: saved } = await createAdminClient()
    .from("rendered_pages")
    .select("image_path")
    .eq("user_id", user.id)
    .eq("page", "story")
    .eq("item_id", `${id}-${String(page).padStart(2, "0")}`)
    .maybeSingle();
  const png = (saved && (await readRender(saved.image_path))) || (await renderPage({ type: "story", data: { storyId: id, page } })).png;
  return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png", "Cache-Control": "private, max-age=31536000, immutable" } });
}
