// Reads SUPABASE_DB_URL from web/.env.local without printing it.
import fs from "node:fs";
import path from "node:path";

export function dbUrl() {
  if (process.env.SUPABASE_DB_URL) return process.env.SUPABASE_DB_URL;
  const env = fs.readFileSync(path.join(process.cwd(), ".env.local"), "utf8");
  const m = env.match(/^SUPABASE_DB_URL=(.*)$/m);
  if (!m || !m[1].trim()) throw new Error("SUPABASE_DB_URL is not set in web/.env.local");
  return m[1].trim();
}
