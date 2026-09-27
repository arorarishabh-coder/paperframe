import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/** Invite-only access (user decision D6): ADMIN_EMAILS from the env, plus the allowed_emails table. */
export function adminEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
}

export async function isAllowed(email: string | null | undefined): Promise<boolean> {
  if (!email) return false;
  const e = email.toLowerCase();
  if (adminEmails().includes(e)) return true;
  const { data } = await createAdminClient().from("allowed_emails").select("email").eq("email", e).maybeSingle();
  return !!data;
}

export const NOT_INVITED = "This Paperframe is private. Ask its owner to add your Google account.";
