import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import release from "./release.json";

/**
 * Remote frame management: commands queued in the app reach the frame in its next sync (about a
 * minute; works behind any router) and come back as results in its ack. Only the current owner's
 * commands are delivered, and a frame can only answer for its own.
 */
export const COMMAND_KINDS = ["refresh", "restart", "reboot", "wifi_setup", "send_logs", "update"] as const;
export type CommandKind = (typeof COMMAND_KINDS)[number];
const RESEND_MS = 5 * 60e3; // a command sent but not answered is offered again (the frame dedupes by id)
const EXPIRE_MS = 48 * 3600e3; // the frame checks in once a day

export const LATEST = release as { version: string; file: string; sha256: string; size: number };

/** Commands for this frame's sync (current owner only). Marks them sent. */
export async function commandsFor(deviceId: string, ownerId: string): Promise<{ id: string; kind: CommandKind }[]> {
  const db = createAdminClient();
  const now = Date.now();
  await db.from("device_commands").update({ status: "expired" }).eq("device_id", deviceId).in("status", ["pending", "sent"]).lt("created_at", new Date(now - EXPIRE_MS).toISOString());
  const { data } = await db
    .from("device_commands")
    .select("id, kind, status, sent_at")
    .eq("device_id", deviceId)
    .eq("user_id", ownerId)
    .in("status", ["pending", "sent"])
    .order("created_at")
    .limit(5);
  const due = (data ?? []).filter((c) => c.status === "pending" || !c.sent_at || now - new Date(c.sent_at).getTime() > RESEND_MS);
  if (due.length) await db.from("device_commands").update({ status: "sent", sent_at: new Date(now).toISOString() }).in("id", due.map((c) => c.id));
  return due.map((c) => ({ id: c.id, kind: c.kind as CommandKind }));
}

/** Results from the frame's ack: [{id, ok, result}]. */
export async function recordCommandResults(deviceId: string, results: unknown) {
  if (!Array.isArray(results)) return;
  const db = createAdminClient();
  for (const r of results.slice(0, 10)) {
    if (!r || typeof r !== "object") continue;
    const { id, ok, result } = r as { id?: unknown; ok?: unknown; result?: unknown };
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/.test(id)) continue;
    await db
      .from("device_commands")
      .update({ status: ok === true ? "done" : "failed", result: typeof result === "string" ? result.slice(0, 300) : null, done_at: new Date().toISOString() })
      .eq("id", id)
      .eq("device_id", deviceId)
      .in("status", ["pending", "sent"]);
  }
}

/** The frame's health report, whitelisted. */
export function cleanHealth(raw: unknown) {
  if (!raw || typeof raw !== "object") return null;
  const h = raw as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : null);
  const str = (v: unknown, max: number) => (typeof v === "string" && v ? v.slice(0, max) : null);
  return { uptime_s: num(h.uptime_s), netd: str(h.netd, 20), update: str(h.update, 200), at: new Date().toISOString() };
}
