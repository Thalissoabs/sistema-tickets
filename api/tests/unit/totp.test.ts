import { describe, expect, it } from "vitest";
import * as OTPAuth from "otpauth";
import {
  createTotpSetup,
  generateRecoveryCodes,
  hashRecoveryCode,
  normalizeRecoveryCode,
  verifyTotp,
} from "../../src/domain/totp.js";

function currentCode(secret: string): string {
  return new OTPAuth.TOTP({
    issuer: "SistemaTickets",
    label: "test",
    secret: OTPAuth.Secret.fromBase32(secret),
    digits: 6,
    period: 30,
  }).generate();
}

describe("TOTP and recovery codes", () => {
  it("creates an otpauth URL and accepts the current code", () => {
    const setup = createTotpSetup("SistemaTickets", "agent@example.com");

    expect(setup.secret).toMatch(/^[A-Z2-7]+=*$/);
    expect(setup.otpauthUrl).toContain("otpauth://totp/");
    expect(setup.otpauthUrl).toContain("issuer=SistemaTickets");
    expect(verifyTotp(setup.secret, currentCode(setup.secret))).toBe(true);
  });

  it("rejects malformed and wrong codes", () => {
    const setup = createTotpSetup("SistemaTickets", "agent@example.com");

    expect(verifyTotp(setup.secret, "12345")).toBe(false);
    expect(verifyTotp(setup.secret, "abcdef")).toBe(false);
    expect(verifyTotp(setup.secret, "1234567")).toBe(false);
    expect(verifyTotp("not-a-secret", "123456")).toBe(false);
  });

  it("generates unique, human-readable recovery codes and hashes them", () => {
    const codes = generateRecoveryCodes();

    expect(codes).toHaveLength(8);
    expect(new Set(codes).size).toBe(8);
    expect(codes.every((code) => /^[A-Z2-9]{5}-[A-Z2-9]{5}$/.test(code))).toBe(true);
    expect(normalizeRecoveryCode(codes[0]!)).toHaveLength(10);
    expect(hashRecoveryCode(codes[0]!)).toHaveLength(64);
    expect(hashRecoveryCode(codes[0]!)).not.toContain(codes[0]!);
    expect(hashRecoveryCode(codes[0]!.toLowerCase())).toBe(hashRecoveryCode(codes[0]!));
  });
});
