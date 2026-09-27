import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAllowed } from "@/lib/access";
import { readRender } from "@/lib/device/render-store";

export const runtime = "nodejs";

/** The signed-in user's own rendered frame page, for the Home preview (QA-68). */
export async function GET(_req: Request, { params }: { params: Promise<{ page: string; item: string }> }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !(await isAllowed(user.email))) return new Response("Sign in first.", { status: 401 });
  const { page, item } = await params;
  const { data: row } = await createAdminClient()
    .from("rendered_pages")
    .select("image_path, etag")
    .eq("user_id", user.id) // only this user's pages
    .eq("page", page)
    .eq("item_id", item)
    .maybeSingle();
  if (!row) return new Response("Not rendered yet.", { status: 404 });
  const png = await readRender(row.image_path);
  if (!png) return new Response("Image missing.", { status: 404 });
  return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png", ETag: `"${row.etag}"`, "Cache-Control": "private, max-age=60" } });
}
