import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { hashToken } from "./tokens";

export type DeviceRow = {
  id: string;
  user_id: string | null;
  hw_id: string;
  name: string;
  panel: string;
  claim_code: string | null;
  claim_expires_at: string | null;
  push_requested_at: string | null;
  push_page: string | null;
  fast_poll_until: string | null; // check in every 20 s until then (the owner is on the Story screen)
};

/** Resolve the calling device from `Authorization: Bearer <token>`; null if missing/unknown. */
export async function authDevice(req: Request): Promise<DeviceRow | null> {
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (token.length < 20 || token.length > 200) return null;
  const { data } = await createAdminClient()
    .from("devices")
    .select("id, user_id, hw_id, name, panel, claim_code, claim_expires_at, push_requested_at, push_page, fast_poll_until")
    .eq("token_hash", hashToken(token))
    .maybeSingle();
  return (data as DeviceRow | null) ?? null;
}

export function unauthorized() {
  return Response.json({ error: "unknown device token" }, { status: 401 });
}
