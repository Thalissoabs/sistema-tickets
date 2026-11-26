import type { Priority } from "@prisma/client";

/** SLA in hours, per priority. Kept as data so it is easy to change. */
export const SLA_HOURS: Record<Priority, number> = {
  URGENT: 4,
  HIGH: 8,
  MEDIUM: 24,
  LOW: 72,
};

/**
 * Adds the priority SLA to a reference time; the database stores the absolute deadline.
 */
export function computeDueAt(priority: Priority, from: Date = new Date()): Date {
  const hours = SLA_HOURS[priority];
  if (!hours) throw new Error(`Unknown priority: ${priority}`);
  return new Date(from.getTime() + hours * 60 * 60 * 1000);
}

/**
 * A ticket is overdue strictly after its due instant.
 */
export function isOverdue(dueAt: Date, now: Date = new Date()): boolean {
  return dueAt.getTime() < now.getTime();
}

/** Remaining hours, rounded to one decimal (negative when overdue). */
export function hoursRemaining(dueAt: Date, now: Date = new Date()): number {
  const diff = (dueAt.getTime() - now.getTime()) / (60 * 60 * 1000);
  return Math.round(diff * 10) / 10;
}

/** Human-readable ticket number: 1 -> TK-0001. */
export function formatTicketNumber(number: number): string {
  if (!Number.isInteger(number) || number < 1) throw new Error(`Invalid ticket number: ${number}`);
  return `TK-${String(number).padStart(4, "0")}`;
}
