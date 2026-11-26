import type { NextFunction, Request, Response } from "express";
import type { Role } from "@prisma/client";
import { prisma } from "../../infra/db.js";
import { verifyAccessToken } from "../../infra/security/tokens.js";
import { ForbiddenError, UnauthorizedError } from "../errors.js";

/**
 * Re-reads the user on every request. The JWT proves identity, but the database
 * is authoritative for isActive/role so demotions and deactivations apply at
 * once instead of waiting for the 15-minute access token to expire.
 */
export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const header = req.header("authorization");
    if (!header?.startsWith("Bearer ")) throw new UnauthorizedError();

    const payload = verifyAccessToken(header.slice("Bearer ".length).trim());
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: { id: true, email: true, role: true, isActive: true, locale: true },
    });

    if (!user?.isActive) throw new UnauthorizedError("Account is not active");

    req.user = { id: user.id, email: user.email, role: user.role, locale: user.locale };
    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Role gate that runs after requireAuth; roles are checked against the fresh
 * database-backed req.user, never against JWT claims.
 */
export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new UnauthorizedError());
      return;
    }
    if (!roles.includes(req.user.role)) {
      next(new ForbiddenError(`Requires one of the roles: ${roles.join(", ")}`));
      return;
    }
    next();
  };
}
