import { createAdminClient } from "@/lib/supabase/admin";
import { forgetFrameWifi } from "@/lib/device/wifi";
import { allow, clientIp } from "@/lib/device/rate-limit";
import { hashToken, newDeviceToken } from "@/lib/device/tokens";
import { withFreshClaimCode } from "@/lib/device/claim-code";

export const runtime = "nodejs";

const HW_ID = /^[A-Za-z0-9._:-]{1,128}$/;

/**
 * A device announces itself. Always issues a fresh token and claim code, and ALWAYS leaves the
 * device unclaimed: knowing a Pi's serial number must never grant access to its owner's pages.
 */
export async function POST(req: Request) {
  if (!(await allow(`register:${clientIp(req)}`, 5, 60))) {
    return Response.json({ error: "too many registrations; try again in a minute" }, { status: 429 });
  }
  const body = await req.json().catch(() => null);
  const hwId = typeof body?.hw_id === "string" ? body.hw_id : "";
  if (!HW_ID.test(hwId)) return Response.json({ error: "hw_id is required (letters, digits, . _ : -)" }, { status: 400 });
  const panel = typeof body?.panel === "string" ? body.panel.slice(0, 32) : "ws75v2";
  const agentVersion = typeof body?.agent_version === "string" ? body.agent_version.slice(0, 32) : null;

  const token = newDeviceToken();
  const db = createAdminClient();
  const { data, error, code } = await withFreshClaimCode((claimCode, expiresAt) =>
    db
      .from("devices")
      .upsert(
        {
          hw_id: hwId,
          panel,
          agent_version: agentVersion,
          token_hash: hashToken(token),
          user_id: null,
          claimed_at: null,
          claim_code: claimCode,
          claim_expires_at: expiresAt,
          push_requested_at: null, // a re-registered frame must not replay the previous owner's push
          push_page: null,
        },
        { onConflict: "hw_id" },
      )
      .select("id")
      .single(),
  );
  if (error || !data) return Response.json({ error: "could not register device" }, { status: 500 });
  await forgetFrameWifi(data.id); // re-registering a serial starts clean: no queued networks or old report

  return Response.json({ device_id: data.id, device_token: token, claim_code: code, claimed: false });
}
