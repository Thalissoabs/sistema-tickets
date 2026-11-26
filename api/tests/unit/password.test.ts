import { describe, expect, it } from "vitest";
import { passwordIssues } from "../../src/domain/password.js";

describe("password policy", () => {
  it("accepts a password with 10+ chars, a letter and a number", () => {
    expect(passwordIssues("StrongPass123")).toEqual([]);
  });

  it("reports every missing requirement", () => {
    expect(passwordIssues("short")).toEqual(["at least 10 characters", "one number"]);
    expect(passwordIssues("abcdefghij")).toEqual(["one number"]);
    expect(passwordIssues("1234567890")).toEqual(["one letter"]);
  });

  it("rejects passwords above 128 characters", () => {
    expect(passwordIssues(`a1${"x".repeat(130)}`)).toContain("at most 128 characters");
  });
});
