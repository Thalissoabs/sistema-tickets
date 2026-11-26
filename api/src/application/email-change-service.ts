import { createHash, randomBytes } from "node:crypto";
import { prisma } from "../infra/db.js";
import { logger } from "../infra/logger.js";
import { verifyPassword } from "../infra/security/passwords.js";
import { ConflictError, UnauthorizedError, UnprocessableError } from "../http/errors.js";
import { normalizeLocale } from "../domain/locale.js";
import { sendEmailChangeNotice, sendEmailChangeVerification } from "./email-service.js";

export const EMAIL_CHANGE_TTL_MINUTES = 30;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Creates a pending e-mail change after re-authenticating the current password.
 * The old address remains active until the link sent to the new address is used.
 */
export async function requestEmailChange(userId: string, newEmail: string, currentPassword: string): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, name: true, passwordHash: true, isActive: true, locale: true },
  });

  if (!user?.isActive) throw new UnauthorizedError("Account is not active");
  if (!(await verifyPassword(currentPassword, user.passwordHash))) {
    throw new UnauthorizedError("Current password is incorrect");
  }

  const email = normalizeEmail(newEmail);
  if (email === normalizeEmail(user.email)) {
    throw new UnprocessableError("Choose a different email address");
  }

  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) throw new ConflictError("Email already registered");

  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + EMAIL_CHANGE_TTL_MINUTES * 60 * 1000);

  await prisma.$transaction([
    prisma.emailChangeToken.deleteMany({ where: { userId, usedAt: null } }),
    prisma.emailChangeToken.create({
      data: { userId, newEmail: email, tokenHash, expiresAt },
    }),
  ]);

  const queued = await sendEmailChangeVerification({
    to: email,
    name: user.name,
    token,
    locale: normalizeLocale(user.locale),
  }).catch((error) => {
    logger.error({ err: error, userId }, "Could not queue email change verification");
    return false;
  });

  if (!queued) {
    // Do not leave a token the user can never receive.
    await prisma.emailChangeToken.deleteMany({ where: { userId, tokenHash } });
    throw new UnprocessableError("Email delivery is not configured");
  }
}

/**
 * Consumes the token in a transaction, rechecks uniqueness and revokes stale sessions.
 */
export async function confirmEmailChange(token: string) {
  const tokenHash = hashToken(token);
  const stored = await prisma.emailChangeToken.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      userId: true,
      newEmail: true,
      usedAt: true,
      expiresAt: true,
      user: { select: { id: true, email: true, name: true, isActive: true, locale: true } },
    },
  });

  if (!stored || stored.usedAt || stored.expiresAt.getTime() <= Date.now() || !stored.user.isActive) {
    throw new UnprocessableError("This email change link is invalid or has expired");
  }

  const previousEmail = normalizeEmail(stored.user.email);
  const newEmail = normalizeEmail(stored.newEmail);

  const updated = await prisma.$transaction(async (tx) => {
    const consumed = await tx.emailChangeToken.updateMany({
      where: { id: stored.id, usedAt: null, expiresAt: { gt: new Date() } },
      data: { usedAt: new Date() },
    });
    if (consumed.count === 0) {
      throw new UnprocessableError("This email change link is invalid or has expired");
    }

    const conflict = await tx.user.findUnique({ where: { email: newEmail }, select: { id: true } });
    if (conflict && conflict.id !== stored.userId) {
      throw new ConflictError("Email already registered");
    }

    const user = await tx.user.update({
      where: { id: stored.userId },
      data: { email: newEmail },
      select: { id: true, email: true, name: true, role: true, locale: true, mfaEnabled: true, createdAt: true },
    });

    // The old refresh cookie must not survive an identity change.
    await tx.refreshToken.updateMany({
      where: { userId: stored.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await tx.mfaChallenge.deleteMany({ where: { userId: stored.userId } });
    await tx.passwordResetToken.deleteMany({ where: { userId: stored.userId } });
    await tx.emailChangeToken.deleteMany({
      where: { userId: stored.userId, id: { not: stored.id }, usedAt: null },
    });

    return user;
  });

  // Alert the old address after the commit; failure must not undo the change.
  await sendEmailChangeNotice({
    to: previousEmail,
    name: stored.user.name,
    newEmail,
    locale: normalizeLocale(stored.user.locale),
  }).catch((error) => {
    logger.warn({ err: error, userId: stored.userId }, "Could not queue email change notice");
  });

  return updated;
}
