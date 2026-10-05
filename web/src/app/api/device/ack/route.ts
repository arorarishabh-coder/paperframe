import { authDevice, unauthorized } from "@/lib/device/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { cleanNet, recordWifiResults } from "@/lib/device/wifi";
import { cleanHealth, recordCommandResults } from "@/lib/device/commands";
import { markNotesSeen } from "@/lib/notes";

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
      // A report only replaces what it carries (a Wi-Fi-only report keeps the last log).
      ...(typeof b?.agent_version === "string" ? { agent_version: str(b.agent_version, 32) } : {}),
      battery: typeof b?.battery === "number" ? b.battery : null,
      ...(typeof b?.log_tail === "string" ? { log_tail: str(b.log_tail, 20_000) } : {}),
      ...(b?.net !== undefined ? { net: cleanNet(b.net) } : {}),
      ...(typeof b?.time_ok === "boolean" ? { time_ok: b.time_ok } : {}),
      ...(b?.health !== undefined ? { health: cleanHealth(b.health) } : {}),
    })
    .eq("id", device.id);
  await recordWifiResults(device.id, b?.wifi_results);
  await recordCommandResults(device.id, b?.command_results);
  if (b?.page === "notes" && device.user_id) await markNotesSeen(device.user_id, b?.etag); // read receipts for the people who wrote them
  return new Response(null, { status: 204 });
}
