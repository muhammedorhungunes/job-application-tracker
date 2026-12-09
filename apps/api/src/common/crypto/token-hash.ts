import { createHash, randomBytes } from "node:crypto";

/** 32 random bytes as base64url (43 characters), for secret links. */
export function generateUrlToken(): string {
  return randomBytes(32).toString("base64url");
}

/**
 * SHA-256 rather than argon2: the token is 256 random bits, so a slow hash
 * adds nothing, and a deterministic one can be looked up by its unique index.
 */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
