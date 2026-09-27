// Apply supabase/migrations/*.sql in order, each in its own transaction, recording what ran.
// Usage: npm run db:migrate
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { dbUrl } from "./env.mjs";

const dir = path.join(process.cwd(), "..", "supabase", "migrations");
const c = new pg.Client({ connectionString: dbUrl(), ssl: { rejectUnauthorized: false } });
await c.connect();
await c.query("create table if not exists public._migrations (name text primary key, applied_at timestamptz not null default now())");
await c.query("alter table public._migrations enable row level security"); // no policies: invisible to app users
const done = new Set((await c.query("select name from public._migrations")).rows.map((r) => r.name));
for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
  if (done.has(file)) { console.log(`skip   ${file} (already applied)`); continue; }
  try {
    await c.query("begin");
    await c.query(fs.readFileSync(path.join(dir, file), "utf8"));
    await c.query("insert into public._migrations (name) values ($1)", [file]);
    await c.query("commit");
    console.log(`apply  ${file}`);
  } catch (e) {
    await c.query("rollback");
    console.error(`FAILED ${file} (rolled back): ${e.message}`);
    process.exitCode = 1;
    break;
  }
}
await c.end();
