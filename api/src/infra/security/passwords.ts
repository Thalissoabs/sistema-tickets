import bcrypt from "bcryptjs";

const COST = 12;

/**
 * Hashes with the current bcrypt cost; increase cost only with a rehash plan.
 */
export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, COST);
}

/**
 * Constant-time bcrypt comparison; callers must avoid account-existence leaks.
 */
export function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}
