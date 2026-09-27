import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAllowed } from "@/lib/access";
import { renderPage } from "@/render";
import { sampleInputs } from "@/render/fixtures";

export const runtime = "nodejs";

/** This photo exactly as the frame will show it (dithered, with its caption). Owner only. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !(await isAllowed(user.email))) return new Response("Sign in first.", { status: 401 });

  const { id } = await params;
  // RLS: returns the row only if it's this user's photo.
  const { data: photo } = await supabase.from("photos").select("original_path, caption").eq("id", id).maybeSingle();
  if (!photo) return new Response("Photo not found.", { status: 404 });

  const { data: blob } = await createAdminClient().storage.from("photos").download(photo.original_path);
  if (!blob) return new Response("Photo file missing.", { status: 404 });

  // Clock and weather are sample values until live data (Phase 3); the device redraws the time anyway.
  const sample = sampleInputs().photos;
  if (sample.type !== "photos") throw new Error("fixture mismatch");
  const { png } = await renderPage({
    type: "photos",
    data: { ...sample.data, image: Buffer.from(await blob.arrayBuffer()), caption: photo.caption ?? "" },
  });
  return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png", "Cache-Control": "private, no-store" } });
}
