import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/** Invite-only access (user decision D6): ADMIN_EMAILS from the env, plus the allowed_emails table. */
export function adminEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
}

export async function isAllowed(email: string | null | undefined): Promise<boolean> {
  if (!email) return false;
  const e = email.toLowerCase();
  const db = createAdminClient();
  if (adminEmails().includes(e)) {
    // The database gate (is_invited) only sees the table, so owners are kept in it too.
    await db.from("allowed_emails").upsert({ email: e, note: "owner" }, { onConflict: "email", ignoreDuplicates: true });
    return true;
  }
  const { data, error } = await db.from("allowed_emails").select("email").eq("email", e).maybeSingle();
  // A lookup failure must not look like "not invited" (that path signs out and may delete the account).
  if (error) throw new Error("Couldn't check access right now. Try again in a moment.");
  return !!data;
}

export const NOT_INVITED = "This Paperframe is private. Ask its owner to add your Google account.";
