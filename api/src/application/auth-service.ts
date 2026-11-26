import type { Role } from "@prisma/client";
import { prisma } from "../infra/db.js";
import { config } from "../infra/config.js";
import { hashPassword, verifyPassword } from "../infra/security/passwords.js";
import { randomBytes } from "node:crypto";
import { verifyMfaCode } from "./mfa-service.js";
import {
  generateRefreshToken,
  hashRefreshToken,
  signAccessToken,
} from "../infra/security/tokens.js";
import { ConflictError, UnauthorizedError } from "../http/errors.js";

export const publicUserSelect = {
  id: true,
  email: true,
  name: true,
  role: true,
  locale: true,
  mfaEnabled: true,
  createdAt: true,
} as const;

export interface RequestMeta {
  userAgent?: string | undefined;
  ip?: string | undefined;
}

export interface SessionResult {
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
  user: {
    id: string;
    email: string;
    name: string;
    role: Role;
    locale: string;
    mfaEnabled: boolean;
    createdAt: Date;
  };
}

export interface MfaRequiredResult {
  mfaRequired: true;
  challengeToken: string;
}

export type LoginResult = SessionResult | MfaRequiredResult;

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

// Verified even when the email does not exist so login timing does not reveal accounts.
const DUMMY_PASSWORD_HASH = "$2a$10$Gk8emCIBeDqXaEMTOmXBHOCO7YWtES46JLOS0XlMmNLmWQrA651Dy";

/**
 * Creates a staff or requester account with a normalized email and hashed password.
 */
export async function createUser(input: {
  name: string;
  email: string;
  password: string;
  role: Role;
}): Promise<SessionResult["user"]> {
  const email = normalizeEmail(input.email);
  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) throw new ConflictError("Email already registered");

  const passwordHash = await hashPassword(input.password);
  return prisma.user.create({
    data: { name: input.name.trim(), email, passwordHash, role: input.role },
    select: publicUserSelect,
  });
}

/**
 * Public registration is always a REQUESTER; the route decides whether it is enabled.
 */
export async function register(input: {
  name: string;
  email: string;
  password: string;
}): Promise<SessionResult["user"]> {
  return createUser({ ...input, role: "REQUESTER" });
}

async function issueSession(
  user: SessionResult["user"],
  meta: RequestMeta,
): Promise<SessionResult> {
  const accessToken = signAccessToken(user);
  const refreshToken = generateRefreshToken();
  const refreshExpiresAt = new Date(Date.now() + config.refreshTokenDays * 24 * 60 * 60 * 1000);

  await prisma.refreshToken.create({
    data: {
      tokenHash: hashRefreshToken(refreshToken),
      userId: user.id,
      expiresAt: refreshExpiresAt,
      userAgent: meta.userAgent?.slice(0, 255),
      ip: meta.ip,
    },
  });

  return { accessToken, refreshToken, refreshExpiresAt, user };
}

async function createMfaChallenge(userId: string): Promise<string> {
  const challengeToken = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

  await prisma.$transaction([
    prisma.mfaChallenge.deleteMany({ where: { userId, usedAt: null } }),
    prisma.mfaChallenge.create({
      data: {
        userId,
        tokenHash: hashRefreshToken(challengeToken),
        expiresAt,
      },
    }),
  ]);

  return challengeToken;
}

/**
 * Verifies credentials with a dummy hash for unknown accounts, then returns a session or MFA challenge.
 */
export async function login(
  input: { email: string; password: string },
  meta: RequestMeta,
): Promise<LoginResult> {
  const email = normalizeEmail(input.email);
  const user = await prisma.user.findUnique({
    where: { email },
    select: { ...publicUserSelect, passwordHash: true, isActive: true },
  });

  const invalid = new UnauthorizedError("Invalid email or password");
  const passwordHash = user?.passwordHash ?? DUMMY_PASSWORD_HASH;
  const ok = await verifyPassword(input.password, passwordHash);
  if (!user || !user.isActive || !ok) throw invalid;

  const { passwordHash: _passwordHash, isActive: _isActive, ...publicUser } = user;
  if (publicUser.mfaEnabled) {
    return { mfaRequired: true, challengeToken: await createMfaChallenge(user.id) };
  }
  return issueSession(publicUser, meta);
}

/**
 * Consumes a short-lived MFA challenge and verifies TOTP or a recovery code exactly once.
 */
export async function completeMfaLogin(
  challengeToken: string,
  code: string,
  meta: RequestMeta,
): Promise<SessionResult> {
  const challenge = await prisma.mfaChallenge.findUnique({
    where: { tokenHash: hashRefreshToken(challengeToken) },
    select: { id: true, userId: true, usedAt: true, expiresAt: true },
  });

  if (!challenge || challenge.usedAt || challenge.expiresAt.getTime() <= Date.now()) {
    throw new UnauthorizedError("Verification challenge expired. Sign in again.");
  }

  const user = await prisma.user.findUnique({
    where: { id: challenge.userId },
    select: { ...publicUserSelect, isActive: true },
  });
  if (!user?.isActive || !user.mfaEnabled) {
    throw new UnauthorizedError("Account is not available for verification");
  }

  if (!(await verifyMfaCode(user.id, code))) {
    throw new UnauthorizedError("The verification code is invalid or expired");
  }

  const consumed = await prisma.mfaChallenge.updateMany({
    where: { id: challenge.id, usedAt: null },
    data: { usedAt: new Date() },
  });
  if (consumed.count === 0) {
    throw new UnauthorizedError("Verification challenge expired. Sign in again.");
  }

  const { isActive: _isActive, ...publicUser } = user;
  return issueSession(publicUser, meta);
}

async function revokeAllForUser(userId: string): Promise<void> {
  await prisma.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

/**
 * Rotates a refresh token atomically; presenting an already-revoked token revokes the family.
 */
export async function refresh(rawToken: string, meta: RequestMeta): Promise<SessionResult> {
  const tokenHash = hashRefreshToken(rawToken);
  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      userId: true,
      revokedAt: true,
      expiresAt: true,
      user: { select: { ...publicUserSelect, isActive: true } },
    },
  });

  if (!stored) throw new UnauthorizedError("Invalid refresh token");

  // A revoked token being presented again means it was stolen or replayed.
  if (stored.revokedAt) {
    await revokeAllForUser(stored.userId);
    throw new UnauthorizedError("Refresh token reuse detected");
  }

  if (stored.expiresAt.getTime() <= Date.now()) {
    throw new UnauthorizedError("Refresh token expired");
  }

  if (!stored.user.isActive) throw new UnauthorizedError("Account is not active");

  const rotated = await prisma.$transaction(async (tx) => {
    const consumed = await tx.refreshToken.updateMany({
      where: { id: stored.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (consumed.count === 0) return null;

    const refreshToken = generateRefreshToken();
    const refreshExpiresAt = new Date(Date.now() + config.refreshTokenDays * 24 * 60 * 60 * 1000);
    await tx.refreshToken.create({
      data: {
        tokenHash: hashRefreshToken(refreshToken),
        userId: stored.userId,
        expiresAt: refreshExpiresAt,
        userAgent: meta.userAgent?.slice(0, 255),
        ip: meta.ip,
      },
    });
    return { refreshToken, refreshExpiresAt };
  });

  if (!rotated) {
    await revokeAllForUser(stored.userId);
    throw new UnauthorizedError("Refresh token reuse detected");
  }

  const { isActive: _isActive, ...publicUser } = stored.user;
  return {
    accessToken: signAccessToken(publicUser),
    refreshToken: rotated.refreshToken,
    refreshExpiresAt: rotated.refreshExpiresAt,
    user: publicUser,
  };
}

/**
 * Revokes the presented refresh token; a missing cookie is a no-op.
 */
export async function logout(rawToken: string | undefined): Promise<void> {
  if (!rawToken) return;
  await prisma.refreshToken.updateMany({
    where: { tokenHash: hashRefreshToken(rawToken), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

/**
 * Reads the current public profile from the database rather than trusting token claims.
 */
export async function getMe(userId: string): Promise<SessionResult["user"]> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { ...publicUserSelect, isActive: true },
  });
  if (!user?.isActive) throw new UnauthorizedError("Account is not active");
  const { isActive: _isActive, ...publicUser } = user;
  return publicUser;
}

/**
 * Persists the user locale after the schema has restricted it to supported values.
 */
export async function updateLocale(
  userId: string,
  locale: SessionResult["user"]["locale"],
): Promise<SessionResult["user"]> {
  await prisma.user.update({ where: { id: userId }, data: { locale } });
  return getMe(userId);
}
