import type { Status } from "@prisma/client";
import { ConflictError } from "../http/errors.js";

/**
 * Allowed status transitions. Anything not listed here is rejected.
 * CLOSED is terminal: a closed ticket cannot be reopened.
 */
const TRANSITIONS: Record<Status, Status[]> = {
  OPEN: ["IN_PROGRESS"],
  IN_PROGRESS: ["RESOLVED"],
  RESOLVED: ["CLOSED", "IN_PROGRESS"],
  CLOSED: [],
};

/**
 * Pure status-machine check used by validation and tests.
 */
export function canTransition(from: Status, to: Status): boolean {
  return TRANSITIONS[from].includes(to);
}

/**
 * Throws a 409 with the allowed transitions when the edge is invalid.
 */
export function assertTransition(from: Status, to: Status): void {
  if (from === to) throw new ConflictError(`Ticket is already ${from}`);
  if (!canTransition(from, to)) {
    throw new ConflictError(`Invalid status transition: ${from} -> ${to}`, {
      allowed: TRANSITIONS[from],
    });
  }
}

/** Timestamps to set when a status changes. */
export function timestampsFor(status: Status, now: Date = new Date()): {
  resolvedAt?: Date | null;
  closedAt?: Date | null;
} {
  if (status === "RESOLVED") return { resolvedAt: now, closedAt: null };
  if (status === "CLOSED") return { closedAt: now };
  if (status === "IN_PROGRESS") return { resolvedAt: null, closedAt: null };
  return {};
}
