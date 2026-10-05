"use server";

import { revalidatePath } from "next/cache";
import { attempt, requireUser, UserError } from "@/lib/auth";
import { encryptToken } from "@/lib/data/oauth";
import { createAdminClient } from "@/lib/supabase/admin";
import { allow } from "@/lib/device/rate-limit";

/** Rename runs as the user: RLS + the column grant allow changing only `name` on their own frame. */
export async function renameFrame(id: unknown, name: unknown) {
  return attempt(async () => {
    if (typeof id !== "string" || typeof name !== "string") throw new UserError("Invalid request.");
    const clean = name.trim().slice(0, 40);
    if (!clean) throw new UserError("Give your frame a name.");
    const { supabase } = await requireUser();
    const { data, error } = await supabase.from("devices").update({ name: clean }).eq("id", id).select("id");
    if (error || !data?.length) throw new UserError("Couldn't rename this frame.");
    revalidatePath("/app");
  });
}

/**
 * "Add a Wi-Fi network" for a move: stored encrypted (server-only table) until the frame picks it
 * up on its next check-in and saves it; the password is wiped as soon as the frame answers.
 */
export async function addFrameWifi(frameId: unknown, ssid: unknown, psk: unknown) {
  return attempt(async () => {
    if (typeof frameId !== "string" || typeof ssid !== "string" || typeof psk !== "string") throw new UserError("Invalid request.");
    const name = ssid.trim();
    if (!name || new TextEncoder().encode(name).length > 32) throw new UserError("Enter the network name exactly as it appears (up to 32 characters).");
    const okPsk = psk === "" || (psk.length >= 8 && psk.length <= 63 && !/[\x00-\x1f\x7f]/.test(psk)) || /^[0-9a-fA-F]{64}$/.test(psk);
    if (!okPsk) throw new UserError("Wi-Fi passwords are 8 to 63 characters (leave it empty for an open network).");
    const { supabase, user } = await requireUser();
    const { data: frame } = await supabase.from("devices").select("id").eq("id", frameId).maybeSingle(); // RLS: own frames only
    if (!frame) throw new UserError("Frame not found.");
    const db = createAdminClient();
    const { count } = await db.from("wifi_requests").select("id", { count: "exact", head: true }).eq("device_id", frameId).eq("status", "pending");
    if ((count ?? 0) >= 5) throw new UserError("Up to 5 networks can wait for the frame at once.");
    const { error } = await db.from("wifi_requests").insert({ user_id: user.id, device_id: frameId, ssid: name, psk_enc: encryptToken(psk) });
    if (error) throw new Error(error.message);
    revalidatePath("/app");
  });
}

export async function removeFrameWifi(id: unknown) {
  return attempt(async () => {
    if (typeof id !== "string") throw new UserError("Invalid request.");
    const { user } = await requireUser();
    await createAdminClient().from("wifi_requests").delete().eq("id", id).eq("user_id", user.id);
    revalidatePath("/app");
  });
}

const COMMANDS = ["refresh", "restart", "reboot", "wifi_setup", "send_logs", "update"] as const;

/** Queue a remote command for the owner's frame; it runs at the frame's next check-in (about a minute). */
export async function sendFrameCommand(frameId: unknown, kind: unknown) {
  return attempt(async () => {
    if (typeof frameId !== "string" || !(COMMANDS as readonly unknown[]).includes(kind)) throw new UserError("Invalid request.");
    const { supabase, user } = await requireUser();
    const { data: frame } = await supabase.from("devices").select("id").eq("id", frameId).maybeSingle(); // RLS: own frames only
    if (!frame) throw new UserError("Frame not found.");
    if (!(await allow(`command:${user.id}`, 30, 3600))) throw new UserError("Lots of commands just now. Try again in a little while.");
    const db = createAdminClient();
    // One of each kind in flight at a time: tapping twice doesn't reboot twice.
    const { data: open } = await db.from("device_commands").select("id").eq("device_id", frameId).eq("kind", kind as string).in("status", ["pending", "sent"]).limit(1);
    if (!open?.length) {
      const { error } = await db.from("device_commands").insert({ device_id: frameId, user_id: user.id, kind: kind as string });
      if (error) throw new Error(error.message);
    }
    revalidatePath("/app");
  });
}
