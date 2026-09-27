import { authDevice, unauthorized } from "@/lib/device/auth";
import { readRender } from "@/lib/device/render-store";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

/** A page bitmap for the calling device's owner only. */
export async function GET(req: Request, { params }: { params: Promise<{ page: string; item: string }> }) {
  const device = await authDevice(req);
  if (!device) return unauthorized();
  if (!device.user_id) return Response.json({ error: "device is not claimed" }, { status: 403 });

  const { page, item } = await params;
  const { data: row } = await createAdminClient()
    .from("rendered_pages")
    .select("image_path, etag")
    .eq("user_id", device.user_id)
    .eq("page", page)
    .eq("item_id", decodeURIComponent(item))
    .maybeSingle();
  if (!row) return Response.json({ error: "no such page" }, { status: 404 });

  const png = await readRender(row.image_path);
  if (!png) return Response.json({ error: "image missing" }, { status: 404 });
  return new Response(new Uint8Array(png), {
    headers: { "Content-Type": "image/png", ETag: `"${row.etag}"`, "Cache-Control": "private, no-store" },
  });
}
