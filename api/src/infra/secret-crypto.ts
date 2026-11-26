import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { config } from "./config.js";

const ALGORITHM = "aes-256-gcm";
const VERSION = "v1";

function encryptionKey(): Buffer {
  // A dedicated key is recommended; the JWT secret keeps local/demo deployments working.
  return createHash("sha256")
    .update(config.settingsEncryptionKey ?? config.jwt.secret)
    .digest();
}

/**
 * Encrypts a secret with AES-256-GCM and a versioned, authenticated envelope.
 */
export function encryptSecret(value: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return [
    VERSION,
    iv.toString("base64url"),
    tag.toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}

/**
 * Returns null for malformed or unauthenticated envelopes; never throws to callers.
 */
export function decryptSecret(payload: string | null | undefined): string | null {
  if (!payload) return null;

  try {
    const [version, iv, tag, encrypted] = payload.split(".");
    if (version !== VERSION || !iv || !tag || !encrypted) return null;

    const decipher = createDecipheriv(
      ALGORITHM,
      encryptionKey(),
      Buffer.from(iv, "base64url"),
    );
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(encrypted, "base64url")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return null;
  }
}
