import { describe, expect, it } from "vitest";
import { assertTransition, canTransition, timestampsFor } from "../../src/domain/ticket-status.js";
import { ConflictError } from "../../src/http/errors.js";

describe("ticket status transitions", () => {
  it("allows the happy path", () => {
    expect(canTransition("OPEN", "IN_PROGRESS")).toBe(true);
    expect(canTransition("IN_PROGRESS", "RESOLVED")).toBe(true);
    expect(canTransition("RESOLVED", "CLOSED")).toBe(true);
    expect(canTransition("RESOLVED", "IN_PROGRESS")).toBe(true);
  });

  it("blocks invalid jumps", () => {
    expect(canTransition("OPEN", "RESOLVED")).toBe(false);
    expect(canTransition("OPEN", "CLOSED")).toBe(false);
    expect(canTransition("CLOSED", "OPEN")).toBe(false);
    expect(canTransition("IN_PROGRESS", "OPEN")).toBe(false);
  });

  it("throws a conflict error with the allowed transitions", () => {
    try {
      assertTransition("OPEN", "CLOSED");
      throw new Error("should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(ConflictError);
      expect((error as ConflictError).details).toEqual({ allowed: ["IN_PROGRESS"] });
    }
  });

  it("rejects a no-op transition", () => {
    expect(() => assertTransition("OPEN", "OPEN")).toThrow("already OPEN");
  });

  it("sets and clears timestamps", () => {
    const now = new Date("2026-11-02T09:00:00.000Z");
    expect(timestampsFor("RESOLVED", now)).toEqual({ resolvedAt: now, closedAt: null });
    expect(timestampsFor("CLOSED", now)).toEqual({ closedAt: now });
    expect(timestampsFor("IN_PROGRESS", now)).toEqual({ resolvedAt: null, closedAt: null });
    expect(timestampsFor("OPEN", now)).toEqual({});
  });
});
