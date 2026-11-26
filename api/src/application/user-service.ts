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

async function revokeTokens(userId: string): Promise<void> {
  await prisma.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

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

export async function updateUser(
  id: string,
  input: UpdateUserInput,
  actorId: string,
): Promise<ManagedUser> {
  const target = await prisma.user.findUnique({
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
    const activeAdmins = await prisma.user.count({ where: { role: "ADMIN", isActive: true } });
    if (activeAdmins <= 1) throw new ConflictError("At least one active admin is required");
  }

  const user = await prisma.user.update({
    where: { id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      role: nextRole,
      isActive: nextActive,
    },
    select: managedUserSelect,
  });

  if (!nextActive || nextRole !== target.role) await revokeTokens(id);
  return user;
}

export async function resetUserPassword(id: string, password: string): Promise<void> {
  const target = await prisma.user.findUnique({ where: { id }, select: { id: true } });
  if (!target) throw new NotFoundError("User not found");

  const passwordHash = await hashPassword(password);
  await prisma.user.update({ where: { id }, data: { passwordHash } });
  await revokeTokens(id);
}
