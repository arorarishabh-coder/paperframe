import "server-only";
import { CLAIM_TTL_MS, newClaimCode } from "./tokens";

type WriteResult = { error: { code?: string; message: string } | null };

/**
 * Run a write that sets a new claim code, retrying with another code if it collides with a
 * frame already waiting (unique index `devices_claim_code_live`, error 23505).
 */
export async function withFreshClaimCode<R extends WriteResult>(write: (code: string, expiresAt: string) => PromiseLike<R>): Promise<R & { code: string }> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const code = newClaimCode();
    const r = await write(code, new Date(Date.now() + CLAIM_TTL_MS).toISOString());
    if (!r.error) return { ...r, code };
    if (r.error.code !== "23505") return { ...r, code };
  }
  throw new Error("Couldn't assign a connection code. Try again.");
}
