import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { Express } from "express";
import * as OTPAuth from "otpauth";
import { createApp } from "../../src/http/app.js";
import { prisma } from "../../src/infra/db.js";
import { hashPassword } from "../../src/infra/security/passwords.js";

const PASSWORD = "StrongPass123!";
const NEW_PASSWORD = "NewStrongPass456!";

let app: Express;

async function cleanDb(): Promise<void> {
  await prisma.emailOutbox.deleteMany();
  await prisma.emailChangeToken.deleteMany();
  await prisma.attachment.deleteMany();
  await prisma.activityLog.deleteMany();
  await prisma.comment.deleteMany();
  await prisma.ticket.deleteMany();
  await prisma.mfaRecoveryCode.deleteMany();
  await prisma.mfaChallenge.deleteMany();
  await prisma.passwordResetToken.deleteMany();
  await prisma.refreshToken.deleteMany();
  await prisma.user.deleteMany();
  await prisma.appSettings.deleteMany();
}

async function createUser(
  email: string,
  role: "ADMIN" | "AGENT" | "REQUESTER",
  isActive = true,
): Promise<string> {
  const user = await prisma.user.create({
    data: {
      email,
      name: email.split("@")[0] ?? "User",
      role,
      isActive,
      passwordHash: await hashPassword(PASSWORD),
    },
    select: { id: true },
  });
  return user.id;
}

function currentCode(secret: string): string {
  return new OTPAuth.TOTP({
    issuer: "SistemaTickets",
    label: "test",
    secret: OTPAuth.Secret.fromBase32(secret),
    digits: 6,
    period: 30,
  }).generate();
}

function wrongCode(secret: string): string {
  const code = currentCode(secret);
  return String((Number(code) + 1) % 1_000_000).padStart(6, "0");
}

async function login(email: string, password = PASSWORD) {
  return request(app).post("/api/v1/auth/login").send({ email, password });
}

function refreshCookie(response: request.Response): string {
  const cookie = (response.headers["set-cookie"] as unknown as string[] | undefined)?.[0];
  if (!cookie) throw new Error("login did not set a refresh cookie");
  return cookie;
}

beforeEach(async () => {
  app = createApp();
  await cleanDb();
});

afterAll(async () => {
  await cleanDb();
  await prisma.$disconnect();
});

describe("TOTP two-factor authentication", () => {
  it("enrolls, challenges the password login and accepts a TOTP code", async () => {
    await createUser("admin@example.com", "ADMIN");
    const initial = await login("admin@example.com");
    expect(initial.status).toBe(200);
    const token = initial.body.accessToken as string;

    const setup = await request(app)
      .post("/api/v1/auth/mfa/setup")
      .set("Authorization", `Bearer ${token}`);
    expect(setup.status).toBe(200);
    const secret = setup.body.secret as string;
    expect(setup.body.otpauthUrl).toContain("otpauth://totp/");

    const rejected = await request(app)
      .post("/api/v1/auth/mfa/enable")
      .set("Authorization", `Bearer ${token}`)
      .send({ secret, code: wrongCode(secret) });
    expect(rejected.status).toBe(401);

    const enabled = await request(app)
      .post("/api/v1/auth/mfa/enable")
      .set("Authorization", `Bearer ${token}`)
      .send({ secret, code: currentCode(secret) });
    expect(enabled.status).toBe(201);
    expect(enabled.body.recoveryCodes).toHaveLength(8);

    const stored = await prisma.user.findUniqueOrThrow({
      where: { email: "admin@example.com" },
      select: { mfaEnabled: true, mfaSecretEncrypted: true },
    });
    expect(stored.mfaEnabled).toBe(true);
    expect(stored.mfaSecretEncrypted).not.toContain(secret);
    expect(stored.mfaSecretEncrypted).toMatch(/^v1\./);

    const codes = await prisma.mfaRecoveryCode.findMany({
      where: { user: { email: "admin@example.com" } },
      select: { codeHash: true },
    });
    expect(codes).toHaveLength(8);
    expect(codes.map((row) => row.codeHash)).not.toContain(enabled.body.recoveryCodes[0]);

    const status = await request(app)
      .get("/api/v1/auth/mfa")
      .set("Authorization", `Bearer ${token}`);
    expect(status.status).toBe(200);
    expect(status.body.mfa).toMatchObject({ enabled: true, recoveryCodesRemaining: 8 });

    const challenged = await login("admin@example.com");
    expect(challenged.status).toBe(200);
    expect(challenged.body).toMatchObject({ mfaRequired: true });
    expect(challenged.body.accessToken).toBeUndefined();
    expect(challenged.headers["set-cookie"]).toBeUndefined();

    const challengeToken = challenged.body.challengeToken as string;
    const invalid = await request(app)
      .post("/api/v1/auth/mfa/verify")
      .send({ challengeToken, code: wrongCode(secret) });
    expect(invalid.status).toBe(401);

    const verified = await request(app)
      .post("/api/v1/auth/mfa/verify")
      .send({ challengeToken, code: currentCode(secret) });
    expect(verified.status).toBe(200);
    expect(verified.body.user.mfaEnabled).toBe(true);
    expect(refreshCookie(verified)).toContain("st_refresh=");

    const replay = await request(app)
      .post("/api/v1/auth/mfa/verify")
      .send({ challengeToken, code: currentCode(secret) });
    expect(replay.status).toBe(401);
  });

  it("accepts a recovery code exactly once and revokes it", async () => {
    await createUser("agent@example.com", "AGENT");
    const initial = await login("agent@example.com");
    const token = initial.body.accessToken as string;
    const setup = await request(app)
      .post("/api/v1/auth/mfa/setup")
      .set("Authorization", `Bearer ${token}`);
    const secret = setup.body.secret as string;
    const enabled = await request(app)
      .post("/api/v1/auth/mfa/enable")
      .set("Authorization", `Bearer ${token}`)
      .send({ secret, code: currentCode(secret) });
    const recoveryCode = enabled.body.recoveryCodes[0] as string;

    const firstChallenge = await login("agent@example.com");
    const first = await request(app).post("/api/v1/auth/mfa/verify").send({
      challengeToken: firstChallenge.body.challengeToken,
      code: recoveryCode,
    });
    expect(first.status).toBe(200);

    const status = await request(app)
      .get("/api/v1/auth/mfa")
      .set("Authorization", `Bearer ${first.body.accessToken as string}`);
    expect(status.body.mfa.recoveryCodesRemaining).toBe(7);

    const secondChallenge = await login("agent@example.com");
    const reused = await request(app).post("/api/v1/auth/mfa/verify").send({
      challengeToken: secondChallenge.body.challengeToken,
      code: recoveryCode,
    });
    expect(reused.status).toBe(401);
  });

  it("requires the password and a code to disable MFA", async () => {
    await createUser("admin@example.com", "ADMIN");
    const initial = await login("admin@example.com");
    const token = initial.body.accessToken as string;
    const setup = await request(app)
      .post("/api/v1/auth/mfa/setup")
      .set("Authorization", `Bearer ${token}`);
    const secret = setup.body.secret as string;
    const enabled = await request(app)
      .post("/api/v1/auth/mfa/enable")
      .set("Authorization", `Bearer ${token}`)
      .send({ secret, code: currentCode(secret) });

    const wrongPassword = await request(app)
      .post("/api/v1/auth/mfa/disable")
      .set("Authorization", `Bearer ${token}`)
      .send({ password: "WrongPass123", code: currentCode(secret) });
    expect(wrongPassword.status).toBe(401);

    const disabled = await request(app)
      .post("/api/v1/auth/mfa/disable")
      .set("Authorization", `Bearer ${token}`)
      .send({ password: PASSWORD, code: currentCode(secret) });
    expect(disabled.status).toBe(204);

    const after = await login("admin@example.com");
    expect(after.status).toBe(200);
    expect(after.body.accessToken).toEqual(expect.any(String));
    expect(after.body.mfaRequired).toBeUndefined();

    const oldCodes = await prisma.mfaRecoveryCode.count({
      where: { user: { email: "admin@example.com" } },
    });
    expect(oldCodes).toBe(0);
    expect(enabled.status).toBe(201);
  });

  it("regenerates recovery codes after verifying the current factor", async () => {
    await createUser("admin@example.com", "ADMIN");
    const initial = await login("admin@example.com");
    const token = initial.body.accessToken as string;
    const setup = await request(app)
      .post("/api/v1/auth/mfa/setup")
      .set("Authorization", `Bearer ${token}`);
    const secret = setup.body.secret as string;
    const enabled = await request(app)
      .post("/api/v1/auth/mfa/enable")
      .set("Authorization", `Bearer ${token}`)
      .send({ secret, code: currentCode(secret) });
    const oldCode = enabled.body.recoveryCodes[0] as string;

    const regenerated = await request(app)
      .post("/api/v1/auth/mfa/recovery-codes")
      .set("Authorization", `Bearer ${token}`)
      .send({ password: PASSWORD, code: currentCode(secret) });
    expect(regenerated.status).toBe(201);
    expect(regenerated.body.recoveryCodes).toHaveLength(8);
    expect(regenerated.body.recoveryCodes).not.toContain(oldCode);

    const challenge = await login("admin@example.com");
    const reused = await request(app).post("/api/v1/auth/mfa/verify").send({
      challengeToken: challenge.body.challengeToken,
      code: oldCode,
    });
    expect(reused.status).toBe(401);
  });
});

describe("password reset by email", () => {
  async function configureEmail(): Promise<void> {
    await prisma.appSettings.create({
      data: {
        id: 1,
        companyName: "Test Helpdesk",
        smtpHost: "mailpit",
        smtpPort: 1025,
        smtpSecure: "none",
        smtpFromName: "Test Helpdesk",
        smtpFromEmail: "support@example.test",
        emailNotificationsEnabled: false,
      },
    });
  }

  async function latestResetLink(): Promise<{ token: string; text: string }> {
    const message = await prisma.emailOutbox.findFirstOrThrow({
      where: { to: "requester@example.com" },
      orderBy: { createdAt: "desc" },
    });
    const match = message.text.match(/reset-password\?token=([A-Za-z0-9_-]+)/);
    if (!match?.[1]) throw new Error(`No reset token in email: ${message.text}`);
    return { token: match[1], text: message.text };
  }

  it("returns the same response for unknown addresses and queues no mail", async () => {
    await configureEmail();
    const response = await request(app)
      .post("/api/v1/auth/password-reset/request")
      .send({ email: "nobody@example.com" });

    expect(response.status).toBe(202);
    expect(response.body.message).toContain("If an account exists");
    expect(await prisma.emailOutbox.count()).toBe(0);
  });

  it("does not queue mail for inactive accounts", async () => {
    await configureEmail();
    await createUser("inactive@example.com", "REQUESTER", false);
    const response = await request(app)
      .post("/api/v1/auth/password-reset/request")
      .send({ email: "inactive@example.com" });

    expect(response.status).toBe(202);
    expect(await prisma.emailOutbox.count()).toBe(0);
  });

  it("localizes the reset email and stores the user's language preference", async () => {
    await configureEmail();
    await createUser("requester@example.com", "REQUESTER");
    const initial = await login("requester@example.com");
    const token = initial.body.accessToken as string;

    const updated = await request(app)
      .patch("/api/v1/auth/me/locale")
      .set("Authorization", `Bearer ${token}`)
      .send({ locale: "pt-BR" });
    expect(updated.status).toBe(200);
    expect(updated.body.user.locale).toBe("pt-BR");

    const invalid = await request(app)
      .patch("/api/v1/auth/me/locale")
      .set("Authorization", `Bearer ${token}`)
      .send({ locale: "fr" });
    expect(invalid.status).toBe(422);

    const requested = await request(app)
      .post("/api/v1/auth/password-reset/request")
      .send({ email: "requester@example.com", locale: "pt-BR" });
    expect(requested.status).toBe(202);

    const message = await prisma.emailOutbox.findFirstOrThrow({ where: { to: "requester@example.com" } });
    expect(message.subject).toContain("Redefina");
    expect(message.text).toContain("Olá");
    expect(message.text).toContain("30 minutos");
  });

  it("queues a one-time link, changes the password and revokes refresh sessions", async () => {
    await configureEmail();
    const requesterId = await createUser("requester@example.com", "REQUESTER");
    await prisma.emailChangeToken.create({
      data: {
        userId: requesterId,
        newEmail: "pending-change@example.com",
        tokenHash: "pending-change-token",
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    const oldSession = await login("requester@example.com");
    const oldCookie = refreshCookie(oldSession);

    const requested = await request(app)
      .post("/api/v1/auth/password-reset/request")
      .send({ email: "requester@example.com" });
    expect(requested.status).toBe(202);
    expect(await prisma.emailOutbox.count()).toBe(1);

    const { token, text } = await latestResetLink();
    expect(text).toContain("expires in 30 minutes");
    const storedToken = await prisma.passwordResetToken.findFirstOrThrow();
    expect(storedToken.tokenHash).not.toBe(token);

    const weak = await request(app)
      .post("/api/v1/auth/password-reset/confirm")
      .send({ token, password: "short" });
    expect(weak.status).toBe(422);

    const confirmed = await request(app)
      .post("/api/v1/auth/password-reset/confirm")
      .send({ token, password: NEW_PASSWORD });
    expect(confirmed.status).toBe(200);

    const reused = await request(app)
      .post("/api/v1/auth/password-reset/confirm")
      .send({ token, password: NEW_PASSWORD });
    expect(reused.status).toBe(422);

    expect(await prisma.emailChangeToken.count({ where: { userId: requesterId } })).toBe(0);

    const oldLogin = await login("requester@example.com");
    expect(oldLogin.status).toBe(401);
    const newLogin = await login("requester@example.com", NEW_PASSWORD);
    expect(newLogin.status).toBe(200);

    const staleRefresh = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Cookie", oldCookie);
    expect(staleRefresh.status).toBe(401);
  });

  it("rejects expired and unknown tokens", async () => {
    await configureEmail();
    await createUser("requester@example.com", "REQUESTER");
    await request(app)
      .post("/api/v1/auth/password-reset/request")
      .send({ email: "requester@example.com" });
    const { token } = await latestResetLink();
    await prisma.passwordResetToken.updateMany({
      where: { tokenHash: { not: "" } },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    const expired = await request(app)
      .post("/api/v1/auth/password-reset/confirm")
      .send({ token, password: NEW_PASSWORD });
    expect(expired.status).toBe(422);

    const unknown = await request(app)
      .post("/api/v1/auth/password-reset/confirm")
      .send({ token: "a".repeat(43), password: NEW_PASSWORD });
    expect(unknown.status).toBe(422);
  });

  it("does not disable MFA when the password is reset", async () => {
    await configureEmail();
    await createUser("requester@example.com", "REQUESTER");
    const initial = await login("requester@example.com");
    const token = initial.body.accessToken as string;
    const setup = await request(app)
      .post("/api/v1/auth/mfa/setup")
      .set("Authorization", `Bearer ${token}`);
    const secret = setup.body.secret as string;
    await request(app)
      .post("/api/v1/auth/mfa/enable")
      .set("Authorization", `Bearer ${token}`)
      .send({ secret, code: currentCode(secret) });

    await request(app)
      .post("/api/v1/auth/password-reset/request")
      .send({ email: "requester@example.com" });
    const { token: resetToken } = await latestResetLink();
    const reset = await request(app)
      .post("/api/v1/auth/password-reset/confirm")
      .send({ token: resetToken, password: NEW_PASSWORD });
    expect(reset.status).toBe(200);

    const after = await login("requester@example.com", NEW_PASSWORD);
    expect(after.status).toBe(200);
    expect(after.body.mfaRequired).toBe(true);
  });
});
