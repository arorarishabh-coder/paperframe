import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { adminEmails, isAllowed } from "@/lib/access";

/** An error whose message is written for the user. Anything else is shown as a generic message. */
export class UserError extends Error {}

/** For server actions: the signed-in, invited user plus a client bound to their session (RLS applies). */
export async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !(await isAllowed(user.email))) throw new UserError("Sign in again to continue.");
  return { supabase, user, isAdmin: adminEmails().includes((user.email ?? "").toLowerCase()) };
}

/**
 * For pages: Next renders a layout and its page concurrently, so each page must gate itself;
 * the layout's check alone would still let the page run (and write) for an uninvited user.
 */
export async function requirePageUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/app");
  if (!(await isAllowed(user.email))) redirect("/auth/denied");
  return { supabase, user, isAdmin: adminEmails().includes((user.email ?? "").toLowerCase()) };
}

/** Run an action body and turn thrown errors into a message the UI can show. */
export async function attempt<T>(fn: () => Promise<T>): Promise<{ error?: string; data?: T }> {
  try {
    return { data: await fn() };
  } catch (e) {
    if (e instanceof UserError) return { error: e.message };
    console.error("action failed:", e); // details stay in the server log
    return { error: "Something went wrong. Try again." };
  }
}
