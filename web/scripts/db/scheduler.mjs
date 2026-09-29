// Point the Supabase scheduler (migration 0010) at the app: stores the app URL and CRON_SECRET
// (from .env.local) in Vault, then shows the job and its latest calls. Never prints the secret.
// Usage: npm run db:scheduler -- https://paperframe-ten.vercel.app     (set / change the URL)
//        npm run db:scheduler                                          (status only)
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { dbUrl } from "./env.mjs";

const url = process.argv[2];
const c = new pg.Client({ connectionString: dbUrl(), ssl: { rejectUnauthorized: false } });
await c.connect();

async function put(name, value, description) {
  const { rows } = await c.query("select id from vault.secrets where name = $1", [name]);
  if (rows.length) await c.query("select vault.update_secret($1, $2)", [rows[0].id, value]);
  else await c.query("select vault.create_secret($1, $2, $3)", [value, name, description]);
}

if (url) {
  if (!/^https:\/\/[^/]+$/.test(url.replace(/\/$/, ""))) throw new Error("Give the app's https origin, e.g. https://paperframe-ten.vercel.app");
  const secret = fs.readFileSync(path.join(process.cwd(), ".env.local"), "utf8").match(/^CRON_SECRET=(.*)$/m)?.[1]?.trim();
  if (!secret) throw new Error("CRON_SECRET is not set in web/.env.local");
  await put("paperframe_url", url.replace(/\/$/, ""), "Paperframe app origin for the pg_cron tick");
  await put("paperframe_cron_secret", secret, "Paperframe CRON_SECRET (must match Vercel)");
  console.log(`Vault: paperframe_url = ${url.replace(/\/$/, "")}, paperframe_cron_secret set`);
}

const job = (await c.query("select schedule, active from cron.job where jobname = 'paperframe-tick'")).rows[0];
console.log("job:", job ? `${job.schedule} (${job.active ? "active" : "PAUSED"})` : "MISSING (run npm run db:migrate)");
const runs = await c.query(
  "select status, start_time, return_message from cron.job_run_details d join cron.job j using (jobid) where j.jobname = 'paperframe-tick' order by start_time desc limit 3",
);
for (const r of runs.rows) console.log(`  cron ${r.start_time.toISOString()} ${r.status} ${r.return_message ?? ""}`);
const calls = await c.query("select status_code, error_msg, timed_out, created from net._http_response order by created desc limit 3");
for (const r of calls.rows) console.log(`  http ${r.created.toISOString()} ${r.status_code ?? ""} ${r.timed_out ? "timed out" : ""}${r.error_msg ?? ""}`);
await c.end();
