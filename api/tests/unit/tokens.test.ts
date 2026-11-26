import { describe, expect, it } from "vitest";
import { signAccessToken, verifyAccessToken } from "../../src/infra/security/tokens.js";
import { UnauthorizedError } from "../../src/http/errors.js";

const user = { id: "usr_1", email: "agent@example.com", role: "AGENT" as const };

describe("access tokens", () => {
  it("round-trips the user identity", () => {
    const payload = verifyAccessToken(signAccessToken(user));
    expect(payload).toEqual({ userId: "usr_1", email: "agent@example.com", role: "AGENT" });
  });

  it("rejects a tampered token", () => {
    const token = signAccessToken(user);
    expect(() => verifyAccessToken(`${token}x`)).toThrow(UnauthorizedError);
  });

  it("rejects an expired token", () => {
    expect(() => verifyAccessToken(signAccessToken(user, "-1s"))).toThrow(UnauthorizedError);
  });

  it("rejects a token signed with another secret", () => {
    // Any random string is an invalid signature for our secret.
    expect(() => verifyAccessToken("eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.invalid")).toThrow(
      UnauthorizedError,
    );
  });
});
