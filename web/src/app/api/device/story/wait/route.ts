import { authDevice, unauthorized } from "@/lib/device/auth";
import { allow } from "@/lib/device/rate-limit";
import { waitForTurn } from "@/lib/story";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 40;

/**
 * GET /api/device/story/wait?seq=N: held open by the frame while a story is open. Answers as soon as
 * the phone turns the page (or the story ends), else after ~25 s; the frame then asks again.
 */
export async function GET(req: Request) {
  const device = await authDevice(req);
  if (!device) return unauthorized();
  if (!device.user_id) return Response.json({ active: false });
  // Each call waits up to 25 s, so a well-behaved frame makes ~3 a minute; this only stops a runaway loop.
  if (!(await allow(`story-wait:${device.id}`, 120, 60))) return Response.json({ active: false, retry_sec: 30 }, { status: 429 });
  const seq = Number(new URL(req.url).searchParams.get("seq") ?? 0);
  const r = await waitForTurn(device.user_id, Number.isFinite(seq) ? seq : 0);
  return Response.json(r, { headers: { "Cache-Control": "no-store" } });
}
