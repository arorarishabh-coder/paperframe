import { authDevice, unauthorized } from "@/lib/device/auth";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

/** The device reports what's on the glass (and its recent log) after each content change. */
export async function POST(req: Request) {
  const device = await authDevice(req);
  if (!device) return unauthorized();
  const b = await req.json().catch(() => ({}));
  const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : null);
  await createAdminClient()
    .from("devices")
    .update({
      last_sync_at: new Date().toISOString(),
      current_page: str(b?.page, 32),
      agent_version: str(b?.agent_version, 32),
      battery: typeof b?.battery === "number" ? b.battery : null,
      log_tail: str(b?.log_tail, 20_000),
    })
    .eq("id", device.id);
  return new Response(null, { status: 204 });
}
