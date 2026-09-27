/** Public env (safe in the browser). Read once so a missing value fails loudly, not as a vague auth error. */
function required(name: string, value: string | undefined): string {
  if (!value) throw new Error(`Missing ${name}: set it in web/.env.local`);
  return value;
}

export const SUPABASE_URL = required("NEXT_PUBLIC_SUPABASE_URL", process.env.NEXT_PUBLIC_SUPABASE_URL);
export const SUPABASE_ANON_KEY = required("NEXT_PUBLIC_SUPABASE_ANON_KEY", process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
