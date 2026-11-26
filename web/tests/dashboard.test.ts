import { describe, expect, it } from "vitest";
import { activeCount, mergeAttention, percentOf } from "../src/lib/dashboard";
import type { Stats, Ticket } from "../src/types";

const stats: Stats = {
  total: 10,
  byStatus: { OPEN: 4, IN_PROGRESS: 3, RESOLVED: 2, CLOSED: 1 },
  overdue: 2,
  avgResolutionHours: 12.5,
};

function ticket(id: string, dueAt: string): Ticket {
  return {
    id,
    number: 1,
    reference: `TK-${id}`,
    title: `Ticket ${id}`,
    description: "",
    status: "OPEN",
    priority: "MEDIUM",
    category: "OTHER",
    dueAt,
    resolvedAt: null,
    closedAt: null,
    createdAt: "2026-11-01T09:00:00.000Z",
    updatedAt: "2026-11-01T09:00:00.000Z",
    createdBy: { id: "u1", name: "Ana", email: "ana@example.com" },
    assignedTo: null,
  };
}

describe("dashboard helpers", () => {
  it("counts active tickets as open plus in progress", () => {
    expect(activeCount(stats)).toBe(7);
  });

  it("rounds percentages and guards division by zero", () => {
    expect(percentOf(3, 10)).toBe(30);
    expect(percentOf(1, 3)).toBe(33);
    expect(percentOf(0, 0)).toBe(0);
  });

  it("merges queues by due date, removes duplicates and caps at five", () => {
    const merged = mergeAttention(
      [ticket("a", "2026-11-05T10:00:00.000Z"), ticket("b", "2026-11-03T10:00:00.000Z")],
      [
        ticket("b", "2026-11-03T10:00:00.000Z"),
        ticket("c", "2026-11-02T10:00:00.000Z"),
        ticket("d", "2026-11-06T10:00:00.000Z"),
        ticket("e", "2026-11-07T10:00:00.000Z"),
        ticket("f", "2026-11-08T10:00:00.000Z"),
      ],
    );

    expect(merged.map((item) => item.id)).toEqual(["c", "b", "a", "d", "e"]);
  });
});
