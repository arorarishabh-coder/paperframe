import { renderPage } from "@/render";
import { sampleInputs, stressInputs } from "@/render/fixtures";

export const runtime = "nodejs";

// Sample inputs never change within a build, so render each page once per server process.
const cache = new Map<string, Promise<{ png: Buffer; etag: string }>>();

/** Sample-data render of one page, e.g. /api/preview/weather. Swapped for live data once jobs exist. */
export async function GET(_req: Request, { params }: { params: Promise<{ page: string }> }) {
  const { page } = await params;
  const all = { ...sampleInputs(), ...stressInputs() };
  // Own keys only: "constructor" etc. must 404, not reach the renderer.
  const input = Object.hasOwn(all, page) ? all[page] : undefined;
  if (!input) return new Response(`Unknown page "${page}"`, { status: 404 });

  if (!cache.has(page)) cache.set(page, renderPage(input));
  const { png, etag } = await cache.get(page)!;
  if (_req.headers.get("if-none-match") === `"${etag}"`) return new Response(null, { status: 304 });
  return new Response(new Uint8Array(png), {
    headers: { "Content-Type": "image/png", ETag: `"${etag}"`, "Cache-Control": "public, max-age=3600" },
  });
}
