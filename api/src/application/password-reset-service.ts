import { createHash, randomBytes } from "node:crypto";
import { prisma } from "../infra/db.js";
import { logger } from "../infra/logger.js";
import { hashPassword } from "../infra/security/passwords.js";
import { UnprocessableError } from "../http/errors.js";
import { normalizeLocale, type SupportedLocale } from "../domain/locale.js";
import { sendPasswordResetEmail } from "./email-service.js";

export const PASSWORD_RESET_TTL_MINUTES = 30;
export const PASSWORD_RESET_GENERIC_MESSAGE =
  "If an account exists for that email, a password reset link has been sent.";

function hashResetToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Queues a one-time reset link without revealing whether the account exists.
 */
export async function requestPasswordReset(
  email: string,
  requestedLocale?: SupportedLocale,
): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { email: normalizeEmail(email) },
    select: { id: true, email: true, name: true, isActive: true, locale: true },
  });

  // Do not reveal whether the address exists, is inactive or has no mailbox.
  if (!user?.isActive) return;

  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashResetToken(token);
  const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MINUTES * 60 * 1000);

  await prisma.$transaction([
    prisma.passwordResetToken.deleteMany({ where: { userId: user.id, usedAt: null } }),
    prisma.passwordResetToken.create({
      data: { userId: user.id, tokenHash, expiresAt },
    }),
  ]);

  const queued = await sendPasswordResetEmail({
    to: user.email,
    name: user.name,
    token,
    locale: requestedLocale ?? normalizeLocale(user.locale),
  }).catch((error) => {
    logger.error({ err: error, userId: user.id }, "Could not queue password reset email");
    return false;
  });

  if (!queued) {
    logger.warn({ userId: user.id }, "Password reset email was not queued; check SMTP settings");
  }
}

/**
 * Consumes the link in a transaction, changes the hash and invalidates pending account flows.
 */
export async function resetPassword(token: string, password: string): Promise<void> {
  const tokenHash = hashResetToken(token);
  const stored = await prisma.passwordResetToken.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      userId: true,
      usedAt: true,
      expiresAt: true,
      user: { select: { isActive: true } },
    },
  });

  if (!stored || stored.usedAt || stored.expiresAt.getTime() <= Date.now() || !stored.user.isActive) {
    throw new UnprocessableError("This password reset link is invalid or has expired");
  }

  const passwordHash = await hashPassword(password);

  await prisma.$transaction(async (tx) => {
    const consumed = await tx.passwordResetToken.updateMany({
      where: { id: stored.id, usedAt: null, expiresAt: { gt: new Date() } },
      data: { usedAt: new Date() },
    });
    if (consumed.count === 0) {
      throw new UnprocessableError("This password reset link is invalid or has expired");
    }

    await tx.user.update({ where: { id: stored.userId }, data: { passwordHash } });
    await tx.refreshToken.updateMany({
      where: { userId: stored.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await tx.mfaChallenge.deleteMany({ where: { userId: stored.userId } });
    await tx.emailChangeToken.deleteMany({ where: { userId: stored.userId } });
    await tx.passwordResetToken.deleteMany({
      where: { userId: stored.userId, id: { not: stored.id }, usedAt: null },
    });
  });
}
