import { describe, expect, it } from "vitest";
import { computeDueAt, formatTicketNumber, hoursRemaining, isOverdue } from "../../src/domain/sla.js";

const base = new Date("2026-11-02T09:00:00.000Z");

describe("SLA rules", () => {
  it.each([
    ["URGENT", "2026-11-02T13:00:00.000Z"],
    ["HIGH", "2026-11-02T17:00:00.000Z"],
    ["MEDIUM", "2026-11-03T09:00:00.000Z"],
    ["LOW", "2026-11-05T09:00:00.000Z"],
  ] as const)("gives %s tickets the configured window", (priority, expected) => {
    expect(computeDueAt(priority, base).toISOString()).toBe(expected);
  });

  it("detects overdue tickets", () => {
    expect(isOverdue(new Date("2026-11-02T08:00:00.000Z"), base)).toBe(true);
    expect(isOverdue(new Date("2026-11-02T10:00:00.000Z"), base)).toBe(false);
  });

  it("reports remaining hours rounded to one decimal", () => {
    expect(hoursRemaining(new Date("2026-11-02T13:00:00.000Z"), base)).toBe(4);
    expect(hoursRemaining(new Date("2026-11-02T10:30:00.000Z"), base)).toBe(1.5);
    expect(hoursRemaining(new Date("2026-11-02T08:00:00.000Z"), base)).toBe(-1);
  });

  it("formats ticket numbers", () => {
    expect(formatTicketNumber(1)).toBe("TK-0001");
    expect(formatTicketNumber(42)).toBe("TK-0042");
    expect(() => formatTicketNumber(0)).toThrow("Invalid ticket number");
  });
});
