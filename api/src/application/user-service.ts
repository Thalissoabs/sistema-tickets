import type { Role } from "@prisma/client";
import { prisma } from "../infra/db.js";
import { hashPassword } from "../infra/security/passwords.js";
import { ConflictError, NotFoundError } from "../http/errors.js";

export const managedUserSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  isActive: true,
  createdAt: true,
} as const;

export interface UpdateUserInput {
  name?: string;
  role?: Role;
  isActive?: boolean;
}

export interface ManagedUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
  createdAt: Date;
}

/**
 * Lists active users by default; inactive users are admin-only at the route layer.
 */
export async function listUsers(options: {
  role?: Role;
  includeInactive?: boolean;
}): Promise<ManagedUser[]> {
  return prisma.user.findMany({
    where: {
      ...(options.includeInactive ? {} : { isActive: true }),
      ...(options.role ? { role: options.role } : {}),
    },
    select: managedUserSelect,
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
  });
}

/**
 * Serializes the last-admin check and update with a PostgreSQL advisory lock.
 */
export async function updateUser(
  id: string,
  input: UpdateUserInput,
  actorId: string,
): Promise<ManagedUser> {
  // The "last active admin" check and the update must be one critical section.
  // Without this advisory lock, two concurrent demotions could both observe two
  // active admins and leave the deployment without one.
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(839201)`;

    const target = await tx.user.findUnique({
      where: { id },
      select: { id: true, role: true, isActive: true },
    });
    if (!target) throw new NotFoundError("User not found");

    const nextRole = input.role ?? target.role;
    const nextActive = input.isActive ?? target.isActive;

    if (id === actorId && (nextRole !== "ADMIN" || !nextActive)) {
      throw new ConflictError("You cannot remove your own admin access");
    }

    if (target.role === "ADMIN" && target.isActive && (nextRole !== "ADMIN" || !nextActive)) {
      const activeAdmins = await tx.user.count({ where: { role: "ADMIN", isActive: true } });
      if (activeAdmins <= 1) throw new ConflictError("At least one active admin is required");
    }

    const user = await tx.user.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        role: nextRole,
        isActive: nextActive,
      },
      select: managedUserSelect,
    });

    if (!nextActive || nextRole !== target.role) {
      await tx.refreshToken.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    return user;
  });
}

/**
 * Admin reset revokes refresh, MFA and pending reset/email-change tokens atomically.
 */
export async function resetUserPassword(id: string, password: string): Promise<void> {
  const target = await prisma.user.findUnique({ where: { id }, select: { id: true } });
  if (!target) throw new NotFoundError("User not found");

  const passwordHash = await hashPassword(password);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id }, data: { passwordHash } });
    await tx.refreshToken.updateMany({
      where: { userId: id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await tx.mfaChallenge.deleteMany({ where: { userId: id } });
    await tx.passwordResetToken.deleteMany({ where: { userId: id } });
    await tx.emailChangeToken.deleteMany({ where: { userId: id } });
  });
}
