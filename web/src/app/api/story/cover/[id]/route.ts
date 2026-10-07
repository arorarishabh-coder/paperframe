import { createClient } from "@/lib/supabase/server";
import { isAllowed } from "@/lib/access";
import { renderPage } from "@/render";
import { storyById } from "@/render/story";

export const runtime = "nodejs";

/** A story's cover as the frame would show it (for the story list in the app). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !(await isAllowed(user.email))) return new Response(null, { status: 401 });
  const { id } = await params;
  if (!storyById(id)) return new Response(null, { status: 404 });
  const { png } = await renderPage({ type: "story", data: { storyId: id, page: 0 } });
  return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png", "Cache-Control": "private, max-age=86400" } });
}
