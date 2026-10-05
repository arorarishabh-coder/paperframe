import "server-only";
import { decryptToken } from "@/lib/data/oauth";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Frame Wi-Fi: networks added in the app reach only that frame (in its sync, over its device
 * token), and their passwords are wiped as soon as the frame reports back. Requests expire after a
 * week. The frame's report (`net`) never contains a password.
 */
export const WIFI_TTL_MS = 7 * 86400e3;
export const NET_STATES = ["online", "no_internet", "offline", "setup", "starting"] as const;

export type FrameNet = { state: (typeof NET_STATES)[number] | null; ssid: string | null; signal: number | null; known: string[]; power: string | null };

/** Pending networks for one frame and its current owner, with passwords, for its sync. Expired ones are removed. */
export async function pendingWifi(deviceId: string, ownerId: string): Promise<{ id: string; ssid: string; psk: string }[]> {
  const db = createAdminClient();
  await db.from("wifi_requests").delete().eq("device_id", deviceId).eq("status", "pending").lt("created_at", new Date(Date.now() - WIFI_TTL_MS).toISOString());
  const { data } = await db
    .from("wifi_requests")
    .select("id, ssid, psk_enc")
    .eq("device_id", deviceId)
    .eq("user_id", ownerId) // never a previous owner's network
    .eq("status", "pending")
    .not("psk_enc", "is", null)
    .order("created_at")
    .limit(5);
  const out: { id: string; ssid: string; psk: string }[] = [];
  for (const r of data ?? []) {
    try {
      out.push({ id: r.id, ssid: r.ssid, psk: decryptToken(r.psk_enc as string) });
    } catch {
      await db.from("wifi_requests").update({ status: "failed", error: "Couldn't read the saved password. Add the network again.", psk_enc: null }).eq("id", r.id);
    }
  }
  return out;
}

/** The frame's results: mark saved/failed and wipe the password either way. */
export async function recordWifiResults(deviceId: string, results: unknown) {
  if (!Array.isArray(results)) return;
  const db = createAdminClient();
  for (const r of results.slice(0, 10)) {
    if (!r || typeof r !== "object" || typeof (r as { id?: unknown }).id !== "string" || !/^[0-9a-f-]{36}$/.test((r as { id: string }).id)) continue;
    const { id, ok, error } = r as { id: string; ok?: unknown; error?: unknown };
    await db
      .from("wifi_requests")
      .update({ status: ok === true ? "saved" : "failed", error: ok === true ? null : typeof error === "string" ? error.slice(0, 200) : "The frame couldn't save that network.", psk_enc: null, applied_at: new Date().toISOString() })
      .eq("id", id)
      .eq("device_id", deviceId); // a frame can only answer for its own requests
  }
}

/** Whitelist the frame's connection report. */
export function cleanNet(raw: unknown): FrameNet | null {
  if (!raw || typeof raw !== "object") return null;
  const n = raw as Record<string, unknown>;
  const str = (v: unknown, max: number) => (typeof v === "string" && v ? v.slice(0, max) : null);
  return {
    state: (NET_STATES as readonly string[]).includes(n.state as string) ? (n.state as FrameNet["state"]) : null,
    ssid: str(n.ssid, 64),
    signal: typeof n.signal === "number" && n.signal >= 0 && n.signal <= 100 ? Math.round(n.signal) : null,
    known: Array.isArray(n.known) ? n.known.filter((k): k is string => typeof k === "string").slice(0, 20).map((k) => k.slice(0, 64)) : [],
    power: str(n.power, 80),
  };
}

/** A frame changing hands (disconnect, re-register, account deleted): forget its networks and report. */
export async function forgetFrameWifi(deviceId: string) {
  const db = createAdminClient();
  await db.from("wifi_requests").delete().eq("device_id", deviceId);
  await db.from("devices").update({ net: null, time_ok: null }).eq("id", deviceId);
}
