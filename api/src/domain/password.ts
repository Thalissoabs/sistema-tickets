const MIN_LENGTH = 12;
const MAX_LENGTH = 128;

/**
 * Returns a list of human-readable problems; empty means the password is acceptable.
 * The demo seed deliberately bypasses this policy so local accounts can use simple
 * credentials; every real password creation/change goes through the API schemas.
 */
export function passwordIssues(password: string): string[] {
  const issues: string[] = [];
  if (password.length < MIN_LENGTH) issues.push(`at least ${MIN_LENGTH} characters`);
  if (password.length > MAX_LENGTH) issues.push(`at most ${MAX_LENGTH} characters`);
  if (!/[a-z]/.test(password)) issues.push("one lowercase letter");
  if (!/[A-Z]/.test(password)) issues.push("one uppercase letter");
  if (!/\d/.test(password)) issues.push("one number");
  if (!/[^A-Za-z0-9]/.test(password)) issues.push("one symbol");
  return issues;
}

/**
 * Convenience predicate around passwordIssues for callers that only need a boolean.
 */
export function isStrongPassword(password: string): boolean {
  return passwordIssues(password).length === 0;
}
