import { describe, expect, it } from "vitest";
import { passwordIssues } from "../../src/domain/password.js";

describe("password policy", () => {
  it("accepts 12+ chars with lower, upper, number and symbol", () => {
    expect(passwordIssues("StrongPass123!")).toEqual([]);
  });

  it("reports every missing requirement", () => {
    expect(passwordIssues("short")).toEqual([
      "at least 12 characters",
      "one uppercase letter",
      "one number",
      "one symbol",
    ]);
    expect(passwordIssues("abcdefghijkl")).toEqual([
      "one uppercase letter",
      "one number",
      "one symbol",
    ]);
    expect(passwordIssues("ABCDEFGHIJKL1!")).toEqual(["one lowercase letter"]);
    expect(passwordIssues("Abcdefghijkl!")).toEqual(["one number"]);
    expect(passwordIssues("Abcdefghijkl1")).toEqual(["one symbol"]);
  });

  it("rejects passwords above 128 characters", () => {
    expect(passwordIssues(`Aa1!${"x".repeat(130)}`)).toContain("at most 128 characters");
  });
});
