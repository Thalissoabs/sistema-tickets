import { createHash, randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";
import type { Role } from "@prisma/client";
import { config } from "../config.js";
import { UnauthorizedError } from "../../http/errors.js";

const ISSUER = "sistema-tickets";
const AUDIENCE = "sistema-tickets-web";

export interface TokenUser {
  id: string;
  email: string;
  role: Role;
}

export interface AccessPayload {
  userId: string;
  email: string;
  role: Role;
}

/** Short-lived access token. `expiresIn` is overridable for tests only. */
export function signAccessToken(user: TokenUser, expiresIn?: string): string {
  const options = {
    algorithm: "HS256" as const,
    expiresIn: (expiresIn ?? config.jwt.expiresIn) as jwt.SignOptions["expiresIn"],
    issuer: ISSUER,
    audience: AUDIENCE,
  };
  return jwt.sign({ email: user.email, role: user.role, type: "access" }, config.jwt.secret, {
    ...options,
    subject: user.id,
  });
}

/**
 * Pins algorithm, issuer, audience and token type before returning claims.
 */
export function verifyAccessToken(token: string): AccessPayload {
  let payload: jwt.JwtPayload;
  try {
    payload = jwt.verify(token, config.jwt.secret, {
      algorithms: ["HS256"],
      issuer: ISSUER,
      audience: AUDIENCE,
    }) as jwt.JwtPayload;
  } catch {
    throw new UnauthorizedError("Invalid or expired access token");
  }

  if (payload.type !== "access" || typeof payload.sub !== "string") {
    throw new UnauthorizedError("Invalid access token");
  }

  return {
    userId: payload.sub,
    email: String(payload.email ?? ""),
    role: payload.role as Role,
  };
}

/** Opaque refresh token: 48 random bytes, URL-safe. Only its hash is stored. */
export function generateRefreshToken(): string {
  return randomBytes(48).toString("base64url");
}

/**
 * Hashes refresh/challenge tokens for at-rest lookup and comparison.
 */
export function hashRefreshToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
