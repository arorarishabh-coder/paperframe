import "server-only";
import { createHash, randomBytes, randomInt } from "node:crypto";

/** 256-bit bearer token for a device. Returned once; only its hash is stored. */
export function newDeviceToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** 6 random digits, leading zeros allowed. */
export function newClaimCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export const CLAIM_TTL_MS = 15 * 60 * 1000;
