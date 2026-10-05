import { authDevice, unauthorized } from "@/lib/device/auth";
import { LATEST } from "@/lib/device/commands";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The current frame software for over-the-air updates: version, bundle path (same origin) and its
 * sha256. Asked for by paperframe-netd (root) with the frame's own token; the bundle is installed
 * only when the owner asks for it ("Update frame software" in the app).
 */
export async function GET(req: Request) {
  const device = await authDevice(req);
  if (!device) return unauthorized();
  if (!device.user_id) return Response.json({ error: "frame not connected to an account" }, { status: 403 });
  return Response.json({ version: LATEST.version, url: LATEST.file, sha256: LATEST.sha256, size: LATEST.size }, { headers: { "Cache-Control": "no-store" } });
}
