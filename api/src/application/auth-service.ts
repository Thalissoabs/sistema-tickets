import type { Role } from "@prisma/client";
import { prisma } from "../infra/db.js";
import { config } from "../infra/config.js";
import { hashPassword, verifyPassword } from "../infra/security/passwords.js";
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
    createdAt: Date;
  };
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

// Verified even when the email does not exist so login timing does not reveal accounts.
const DUMMY_PASSWORD_HASH = "$2a$10$Gk8emCIBeDqXaEMTOmXBHOCO7YWtES46JLOS0XlMmNLmWQrA651Dy";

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

export async function login(
  input: { email: string; password: string },
  meta: RequestMeta,
): Promise<SessionResult> {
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
  return issueSession(publicUser, meta);
}

async function revokeAllForUser(userId: string): Promise<void> {
  await prisma.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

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

export async function logout(rawToken: string | undefined): Promise<void> {
  if (!rawToken) return;
  await prisma.refreshToken.updateMany({
    where: { tokenHash: hashRefreshToken(rawToken), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function getMe(userId: string): Promise<SessionResult["user"]> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { ...publicUserSelect, isActive: true },
  });
  if (!user?.isActive) throw new UnauthorizedError("Account is not active");
  const { isActive: _isActive, ...publicUser } = user;
  return publicUser;
}
