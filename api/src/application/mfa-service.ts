import { prisma } from "../infra/db.js";
import { decryptSecret, encryptSecret } from "../infra/secret-crypto.js";
import { verifyPassword } from "../infra/security/passwords.js";
import { ConflictError, NotFoundError, UnauthorizedError } from "../http/errors.js";
import {
  createTotpSetup,
  generateRecoveryCodes,
  hashRecoveryCode,
  normalizeRecoveryCode,
  verifyTotp,
} from "../domain/totp.js";

export interface MfaStatus {
  enabled: boolean;
  recoveryCodesRemaining: number;
}

/**
 * Returns whether MFA is enabled and how many recovery codes remain.
 */
export async function getMfaStatus(userId: string): Promise<MfaStatus> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, mfaEnabled: true },
  });
  if (!user) throw new NotFoundError("User not found");

  const recoveryCodesRemaining = await prisma.mfaRecoveryCode.count({
    where: { userId, usedAt: null },
  });
  return { enabled: user.mfaEnabled, recoveryCodesRemaining };
}

/**
 * Creates a secret without persisting it; enrollment only completes after a valid code.
 */
export async function createMfaSetup(userId: string): Promise<{
  secret: string;
  otpauthUrl: string;
}> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, mfaEnabled: true },
  });
  if (!user) throw new NotFoundError("User not found");
  if (user.mfaEnabled) throw new ConflictError("Two-factor authentication is already enabled");

  const settings = await prisma.appSettings.findUnique({
    where: { id: 1 },
    select: { companyName: true },
  });
  return createTotpSetup(settings?.companyName ?? "SistemaTickets", user.email);
}

/**
 * Persists the secret, recovery hashes and revocation in one transaction.
 */
export async function enableMfa(
  userId: string,
  secret: string,
  code: string,
): Promise<{ recoveryCodes: string[] }> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, mfaEnabled: true },
  });
  if (!user) throw new NotFoundError("User not found");
  if (user.mfaEnabled) throw new ConflictError("Two-factor authentication is already enabled");
  if (!verifyTotp(secret, code)) {
    throw new UnauthorizedError("The verification code is invalid or expired");
  }

  const recoveryCodes = generateRecoveryCodes();
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: {
        mfaEnabled: true,
        mfaSecretEncrypted: encryptSecret(secret),
        mfaEnabledAt: new Date(),
      },
    });
    await tx.mfaRecoveryCode.deleteMany({ where: { userId } });
    await tx.mfaRecoveryCode.createMany({
      data: recoveryCodes.map((value) => ({ userId, codeHash: hashRecoveryCode(value) })),
    });
    await tx.mfaChallenge.deleteMany({ where: { userId } });
    // Existing refresh tokens predate MFA; force a fresh password + TOTP login.
    await tx.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  });

  return { recoveryCodes };
}

async function verifySecondFactor(userId: string, code: string): Promise<"totp" | "recovery" | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { mfaEnabled: true, mfaSecretEncrypted: true },
  });
  if (!user?.mfaEnabled || !user.mfaSecretEncrypted) return null;

  const normalized = code.trim();
  if (/^\d{6}$/.test(normalized)) {
    const secret = decryptSecret(user.mfaSecretEncrypted);
    return secret && verifyTotp(secret, normalized) ? "totp" : null;
  }

  const recoveryCode = normalizeRecoveryCode(code);
  if (recoveryCode.length !== 10) return null;
  const stored = await prisma.mfaRecoveryCode.findFirst({
    where: { userId, codeHash: hashRecoveryCode(code), usedAt: null },
    select: { id: true },
  });
  if (!stored) return null;

  const consumed = await prisma.mfaRecoveryCode.updateMany({
    where: { id: stored.id, usedAt: null },
    data: { usedAt: new Date() },
  });
  return consumed.count === 1 ? "recovery" : null;
}

/**
 * Verifies TOTP or consumes one recovery code; recovery codes are single-use.
 */
export async function verifyMfaCode(userId: string, code: string): Promise<boolean> {
  return (await verifySecondFactor(userId, code)) !== null;
}

/**
 * Requires both password and second factor, then clears secrets and sessions atomically.
 */
export async function disableMfa(
  userId: string,
  password: string,
  code: string,
): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { passwordHash: true, mfaEnabled: true },
  });
  if (!user) throw new NotFoundError("User not found");
  if (!user.mfaEnabled) throw new ConflictError("Two-factor authentication is not enabled");
  if (!(await verifyPassword(password, user.passwordHash))) {
    throw new UnauthorizedError("Invalid password or verification code");
  }
  if (!(await verifySecondFactor(userId, code))) {
    throw new UnauthorizedError("Invalid password or verification code");
  }

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: { mfaEnabled: false, mfaSecretEncrypted: null, mfaEnabledAt: null },
    });
    await tx.mfaRecoveryCode.deleteMany({ where: { userId } });
    await tx.mfaChallenge.deleteMany({ where: { userId } });
    await tx.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  });
}

/**
 * Requires password and second factor before replacing all recovery codes.
 */
export async function regenerateRecoveryCodes(
  userId: string,
  password: string,
  code: string,
): Promise<{ recoveryCodes: string[] }> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { passwordHash: true, mfaEnabled: true },
  });
  if (!user) throw new NotFoundError("User not found");
  if (!user.mfaEnabled) throw new ConflictError("Two-factor authentication is not enabled");
  if (!(await verifyPassword(password, user.passwordHash))) {
    throw new UnauthorizedError("Invalid password or verification code");
  }
  if (!(await verifySecondFactor(userId, code))) {
    throw new UnauthorizedError("Invalid password or verification code");
  }

  const recoveryCodes = generateRecoveryCodes();
  await prisma.$transaction(async (tx) => {
    await tx.mfaRecoveryCode.deleteMany({ where: { userId } });
    await tx.mfaRecoveryCode.createMany({
      data: recoveryCodes.map((value) => ({ userId, codeHash: hashRecoveryCode(value) })),
    });
  });
  return { recoveryCodes };
}
