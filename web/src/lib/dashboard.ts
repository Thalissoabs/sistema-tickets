import type { Stats, Status, Ticket } from "../types";

export const statusOrder: Status[] = ["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"];

export function activeCount(stats: Stats): number {
  return stats.byStatus.OPEN + stats.byStatus.IN_PROGRESS;
}

export function percentOf(value: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((value / total) * 100);
}

/**
 * Merges the open and in-progress queues into one deadline list.
 * Tickets are de-duplicated by id and capped so the dashboard stays scannable.
 */
export function mergeAttention(...lists: Ticket[][]): Ticket[] {
  const seen = new Set<string>();
  const merged: Ticket[] = [];

  for (const ticket of lists.flat()) {
    if (seen.has(ticket.id)) continue;
    seen.add(ticket.id);
    merged.push(ticket);
  }

  return merged
    .sort((left, right) => new Date(left.dueAt).getTime() - new Date(right.dueAt).getTime())
    .slice(0, 5);
}
