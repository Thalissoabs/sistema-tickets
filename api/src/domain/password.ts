const MIN_LENGTH = 10;
const MAX_LENGTH = 128;

/** Returns a list of human-readable problems; empty means the password is acceptable. */
export function passwordIssues(password: string): string[] {
  const issues: string[] = [];
  if (password.length < MIN_LENGTH) issues.push(`at least ${MIN_LENGTH} characters`);
  if (password.length > MAX_LENGTH) issues.push(`at most ${MAX_LENGTH} characters`);
  if (!/[a-zA-Z]/.test(password)) issues.push("one letter");
  if (!/\d/.test(password)) issues.push("one number");
  return issues;
}

export function isStrongPassword(password: string): boolean {
  return passwordIssues(password).length === 0;
}
