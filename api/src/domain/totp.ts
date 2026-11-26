import { createHash, randomInt } from "node:crypto";
import * as OTPAuth from "otpauth";

const RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const RECOVERY_LENGTH = 10;

export interface TotpSetup {
  secret: string;
  otpauthUrl: string;
}

/**
 * Creates a new TOTP secret and otpauth URI for authenticator enrollment.
 */
export function createTotpSetup(issuer: string, label: string): TotpSetup {
  const secret = new OTPAuth.Secret({ size: 20 });
  const totp = new OTPAuth.TOTP({
    issuer,
    label,
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    secret,
  });
  return { secret: secret.base32, otpauthUrl: totp.toString() };
}

/**
 * Validates a six-digit TOTP with one 30-second step of clock drift.
 */
export function verifyTotp(secret: string, token: string): boolean {
  if (!/^\d{6}$/.test(token.trim())) return false;
  try {
    const totp = new OTPAuth.TOTP({
      issuer: "SistemaTickets",
      label: "verification",
      algorithm: "SHA1",
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(secret),
    });
    // One step of clock drift is tolerated in each direction.
    return totp.validate({ token: token.trim(), window: 1 }) !== null;
  } catch {
    return false;
  }
}

/**
 * Normalizes user formatting before hashing or comparison.
 */
export function normalizeRecoveryCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/**
 * Generates human-readable, unique recovery codes using a non-ambiguous alphabet.
 */
export function generateRecoveryCodes(count = 8): string[] {
  const codes = new Set<string>();
  while (codes.size < count) {
    let raw = "";
    for (let index = 0; index < RECOVERY_LENGTH; index += 1) {
      raw += RECOVERY_ALPHABET[randomInt(0, RECOVERY_ALPHABET.length)];
    }
    codes.add(`${raw.slice(0, 5)}-${raw.slice(5)}`);
  }
  return [...codes];
}

/**
 * Hashes a recovery code for storage; the plaintext is never persisted.
 */
export function hashRecoveryCode(code: string): string {
  return createHash("sha256").update(normalizeRecoveryCode(code)).digest("hex");
}
