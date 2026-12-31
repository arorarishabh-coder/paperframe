import { authDevice, unauthorized } from "@/lib/device/auth";
import { buildManifest, etagOf } from "@/lib/device/manifest";
import { withFreshClaimCode } from "@/lib/device/claim-code";
import { ensureSettings } from "@/lib/settings";
import { pendingWifi } from "@/lib/device/wifi";
import { commandsFor, LATEST } from "@/lib/device/commands";
import { createAdminClient } from "@/lib/supabase/admin";
import { wakeConfig } from "@/lib/device/wake";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function reply(body: unknown, etag: string, req: Request) {
  if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers: { ETag: etag } });
  return Response.json(body, { headers: { ETag: etag, "Cache-Control": "no-store" } });
}

export async function GET(req: Request) {
  const device = await authDevice(req);
  if (!device) return unauthorized();
  const db = createAdminClient();
  const now = new Date();

  if (!device.user_id) {
    // Unclaimed: keep a valid code on screen, rotating it when it expires.
    let code = device.claim_code;
    if (!code || !device.claim_expires_at || new Date(device.claim_expires_at) <= now) {
      ({ code } = await withFreshClaimCode((c, expiresAt) =>
        db.from("devices").update({ claim_code: c, claim_expires_at: expiresAt, last_sync_at: now.toISOString() }).eq("id", device.id),
      ));
    } else {
      await db.from("devices").update({ last_sync_at: now.toISOString() }).eq("id", device.id);
    }
    const body = { claimed: false, claim_code: code };
    return reply(body, etagOf(body), req);
  }

  await db.from("devices").update({ last_sync_at: now.toISOString() }).eq("id", device.id);
  const settings = await ensureSettings(device.user_id);
  const { body } = await buildManifest(settings, device.push_requested_at, device.push_page);
  // Networks added in the app ("before you move") and remote commands: only to this frame and
  // its current owner, over its own token. The latest software version lets the frame say "update available".
  // wake: the frame's secret Sync-now topic (lib/device/wake.ts), only to this frame.
  const [wifi, commands] = await Promise.all([pendingWifi(device.id, device.user_id), commandsFor(device.id, device.user_id)]);
  const extra = { ...(wifi.length ? { wifi_add: wifi } : {}), ...(commands.length ? { commands } : {}), latest_version: LATEST.version };
  const wake = wakeConfig(device.id);
  const full = { ...body, config: { ...body.config, ...extra, ...(wake ? { wake } : {}) } };
  return reply(full, etagOf(full), req);
}
