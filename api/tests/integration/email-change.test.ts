import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { Express } from "express";
import { createApp } from "../../src/http/app.js";
import { prisma } from "../../src/infra/db.js";
import { hashPassword } from "../../src/infra/security/passwords.js";

const PASSWORD = "StrongPass123!";
const NEW_EMAIL = "new-address@example.com";

let app: Express;

async function cleanDb(): Promise<void> {
  await prisma.emailOutbox.deleteMany();
  await prisma.emailChangeToken.deleteMany();
  await prisma.passwordResetToken.deleteMany();
  await prisma.mfaChallenge.deleteMany();
  await prisma.refreshToken.deleteMany();
  await prisma.user.deleteMany();
  await prisma.appSettings.deleteMany();
}

async function configureEmail(): Promise<void> {
  await prisma.appSettings.create({
    data: {
      id: 1,
      companyName: "SistemaTickets",
      smtpHost: "smtp.example.test",
      smtpPort: 587,
      smtpSecure: "starttls",
      smtpFromName: "Support",
      smtpFromEmail: "support@example.test",
      emailNotificationsEnabled: false,
    },
  });
}

async function createUser(email = "old-address@example.com", locale = "en"): Promise<string> {
  const user = await prisma.user.create({
    data: {
      email,
      name: "Email Tester",
      role: "REQUESTER",
      locale,
      passwordHash: await hashPassword(PASSWORD),
    },
    select: { id: true },
  });
  return user.id;
}

async function login(email = "old-address@example.com", password = PASSWORD) {
  return request(app).post("/api/v1/auth/login").send({ email, password });
}

function refreshCookie(response: request.Response): string {
  const cookie = (response.headers["set-cookie"] as unknown as string[] | undefined)?.[0];
  if (!cookie) throw new Error("login did not set a refresh cookie");
  return cookie;
}

function verificationToken(text: string): string {
  const match = text.match(/\/confirm-email\?token=([A-Za-z0-9_-]+)/);
  if (!match?.[1]) throw new Error(`verification link not found in: ${text}`);
  return match[1];
}

beforeEach(async () => {
  app = createApp();
  await cleanDb();
});

afterAll(async () => {
  await cleanDb();
  await prisma.$disconnect();
});

describe("self-service email change", () => {
  it("requires the current password and rejects an address already in use", async () => {
    await configureEmail();
    await createUser();
    await createUser("taken@example.com");
    const session = await login();
    const token = session.body.accessToken as string;

    const wrongPassword = await request(app)
      .post("/api/v1/auth/email-change/request")
      .set("Authorization", `Bearer ${token}`)
      .send({ newEmail: NEW_EMAIL, currentPassword: "WrongPass123!" });
    expect(wrongPassword.status).toBe(401);

    const duplicate = await request(app)
      .post("/api/v1/auth/email-change/request")
      .set("Authorization", `Bearer ${token}`)
      .send({ newEmail: "taken@example.com", currentPassword: PASSWORD });
    expect(duplicate.status).toBe(409);

    const same = await request(app)
      .post("/api/v1/auth/email-change/request")
      .set("Authorization", `Bearer ${token}`)
      .send({ newEmail: "old-address@example.com", currentPassword: PASSWORD });
    expect(same.status).toBe(422);

    expect(await prisma.emailChangeToken.count()).toBe(0);
  });

  it("queues a hashed token, confirms it once, updates the email and revokes sessions", async () => {
    await configureEmail();
    await createUser();
    const session = await login();
    const accessToken = session.body.accessToken as string;
    const cookie = refreshCookie(session);

    const requested = await request(app)
      .post("/api/v1/auth/email-change/request")
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ newEmail: NEW_EMAIL, currentPassword: PASSWORD });
    expect(requested.status).toBe(202);

    const outbox = await prisma.emailOutbox.findFirstOrThrow({ where: { to: NEW_EMAIL } });
    expect(outbox.subject).toContain("Confirm your");
    const token = verificationToken(outbox.text);
    const stored = await prisma.emailChangeToken.findFirstOrThrow();
    expect(stored.newEmail).toBe(NEW_EMAIL);
    expect(stored.tokenHash).not.toBe(token);

    const confirmed = await request(app).post("/api/v1/auth/email-change/confirm").send({ token });
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.user.email).toBe(NEW_EMAIL);
    expect(confirmed.body.user).not.toHaveProperty("passwordHash");

    // The old address is alerted, and the old session cannot rotate.
    const notice = await prisma.emailOutbox.findFirstOrThrow({
      where: { to: "old-address@example.com", subject: { contains: "was changed" } },
    });
    expect(notice.text).toContain(NEW_EMAIL);

    const reused = await request(app).post("/api/v1/auth/email-change/confirm").send({ token });
    expect(reused.status).toBe(422);

    const staleRefresh = await request(app).post("/api/v1/auth/refresh").set("Cookie", cookie);
    expect(staleRefresh.status).toBe(401);

    const oldLogin = await login("old-address@example.com");
    expect(oldLogin.status).toBe(401);
    const newLogin = await login(NEW_EMAIL);
    expect(newLogin.status).toBe(200);
  });

  it("keeps the token usable when the target address becomes taken during confirmation", async () => {
    await configureEmail();
    await createUser();
    const session = await login();
    const accessToken = session.body.accessToken as string;

    await request(app)
      .post("/api/v1/auth/email-change/request")
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ newEmail: NEW_EMAIL, currentPassword: PASSWORD });
    const outbox = await prisma.emailOutbox.findFirstOrThrow({ where: { to: NEW_EMAIL } });
    const token = verificationToken(outbox.text);

    await createUser(NEW_EMAIL);
    const conflict = await request(app).post("/api/v1/auth/email-change/confirm").send({ token });
    expect(conflict.status).toBe(409);

    const stored = await prisma.emailChangeToken.findFirstOrThrow();
    expect(stored.usedAt).toBeNull();
  });

  it("localizes the verification email for the account locale", async () => {
    await configureEmail();
    await createUser("old-address@example.com", "pt-BR");
    const session = await login();
    const accessToken = session.body.accessToken as string;

    const requested = await request(app)
      .post("/api/v1/auth/email-change/request")
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ newEmail: NEW_EMAIL, currentPassword: PASSWORD });
    expect(requested.status).toBe(202);

    const outbox = await prisma.emailOutbox.findFirstOrThrow({ where: { to: NEW_EMAIL } });
    expect(outbox.subject).toContain("Confirme seu novo e-mail");
    expect(outbox.text).toContain("Olá Email Tester");
  });

  it("does not create a pending token when delivery is not configured", async () => {
    await createUser();
    const session = await login();
    const accessToken = session.body.accessToken as string;

    const requested = await request(app)
      .post("/api/v1/auth/email-change/request")
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ newEmail: NEW_EMAIL, currentPassword: PASSWORD });
    expect(requested.status).toBe(422);
    expect(await prisma.emailChangeToken.count()).toBe(0);
  });
});
