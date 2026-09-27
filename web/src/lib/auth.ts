import "server-only";
import { createClient } from "@/lib/supabase/server";
import { adminEmails, isAllowed } from "@/lib/access";

/** For server actions: the signed-in, invited user plus a client bound to their session (RLS applies). */
export async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !(await isAllowed(user.email))) throw new Error("Sign in again to continue.");
  return { supabase, user, isAdmin: adminEmails().includes((user.email ?? "").toLowerCase()) };
}

/** Run an action body and turn thrown errors into a message the UI can show. */
export async function attempt<T>(fn: () => Promise<T>): Promise<{ error?: string; data?: T }> {
  try {
    return { data: await fn() };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Something went wrong. Try again." };
  }
}
