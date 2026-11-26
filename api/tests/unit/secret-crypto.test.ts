import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret } from "../../src/infra/secret-crypto.js";

describe("secret encryption", () => {
  it("round-trips a secret without storing the plaintext", () => {
    const encrypted = encryptSecret("super-secret-smtp-password");

    expect(encrypted).not.toContain("super-secret-smtp-password");
    expect(encrypted.startsWith("v1.")).toBe(true);
    expect(decryptSecret(encrypted)).toBe("super-secret-smtp-password");
  });

  it("rejects tampered payloads", () => {
    const encrypted = encryptSecret("not-a-real-password");
    const parts = encrypted.split(".");
    parts[3] = `${parts[3]?.slice(0, -2)}AA`;

    expect(decryptSecret(parts.join("."))).toBeNull();
    expect(decryptSecret(null)).toBeNull();
    expect(decryptSecret("v1.bad")).toBeNull();
  });
});
