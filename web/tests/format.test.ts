import { describe, expect, it } from "vitest";
import { isOverdue, initials } from "../src/lib/format";

describe("format helpers", () => {
  it("never marks resolved or closed tickets as overdue", () => {
    const past = new Date(Date.now() - 3_600_000).toISOString();
    expect(isOverdue(past, "OPEN")).toBe(true);
    expect(isOverdue(past, "RESOLVED")).toBe(false);
    expect(isOverdue(past, "CLOSED")).toBe(false);
  });

  it("builds initials from the first two names", () => {
    expect(initials("Ana Maria Silva")).toBe("AM");
    expect(initials("Bruno")).toBe("B");
  });
});
