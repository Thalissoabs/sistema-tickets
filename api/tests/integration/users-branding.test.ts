import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { Express } from "express";
import { existsSync, rmSync } from "node:fs";
import { createApp } from "../../src/http/app.js";
import { prisma } from "../../src/infra/db.js";
import { hashPassword } from "../../src/infra/security/passwords.js";

const PASSWORD = "StrongPass123!";
const NEW_PASSWORD = "NewStrongPass456!";
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=",
  "base64",
);

let app: Express;

async function cleanDb(): Promise<void> {
  await prisma.emailOutbox.deleteMany();
  await prisma.emailChangeToken.deleteMany();
  await prisma.attachment.deleteMany();
  await prisma.activityLog.deleteMany();
  await prisma.comment.deleteMany();
  await prisma.ticket.deleteMany();
  await prisma.refreshToken.deleteMany();
  await prisma.user.deleteMany();
  await prisma.appSettings.deleteMany();
  if (existsSync("test-uploads")) rmSync("test-uploads", { recursive: true, force: true });
}

async function createUser(
  email: string,
  role: "ADMIN" | "AGENT" | "REQUESTER",
  isActive = true,
): Promise<string> {
  const user = await prisma.user.create({
    data: { email, name: email.split("@")[0] ?? "User", role, isActive, passwordHash: await hashPassword(PASSWORD) },
    select: { id: true },
  });
  return user.id;
}

async function login(email: string, password = PASSWORD): Promise<string> {
  const response = await request(app).post("/api/v1/auth/login").send({ email, password });
  expect(response.status).toBe(200);
  return response.body.accessToken as string;
}

beforeEach(async () => {
  app = createApp();
  await cleanDb();
});

afterAll(async () => {
  await cleanDb();
  await prisma.$disconnect();
});

describe("user administration", () => {
  it("lets an admin list inactive users but hides them from agents", async () => {
    await createUser("admin@example.com", "ADMIN");
    await createUser("agent@example.com", "AGENT");
    await createUser("gone@example.com", "REQUESTER", false);

    const adminToken = await login("admin@example.com");
    const adminList = await request(app)
      .get("/api/v1/users?includeInactive=true")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(adminList.status).toBe(200);
    expect(adminList.body.users).toHaveLength(3);
    expect(adminList.body.users.find((user: { email: string }) => user.email === "gone@example.com")).toMatchObject({
      isActive: false,
    });

    const agentToken = await login("agent@example.com");
    const agentList = await request(app)
      .get("/api/v1/users")
      .set("Authorization", `Bearer ${agentToken}`);
    expect(agentList.status).toBe(200);
    expect(agentList.body.users).toHaveLength(2);

    const forbidden = await request(app)
      .get("/api/v1/users?includeInactive=true")
      .set("Authorization", `Bearer ${agentToken}`);
    expect(forbidden.status).toBe(403);
  });

  it("updates name, role and active state; deactivation revokes the session", async () => {
    await createUser("admin@example.com", "ADMIN");
    const targetId = await createUser("agent@example.com", "AGENT");
    const adminToken = await login("admin@example.com");
    const targetCookie = (
      await request(app).post("/api/v1/auth/login").send({ email: "agent@example.com", password: PASSWORD })
    ).headers["set-cookie"] as unknown as string[];

    const updated = await request(app)
      .patch(`/api/v1/users/${targetId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ name: "Support Lead", role: "ADMIN" });
    expect(updated.status).toBe(200);
    expect(updated.body.user).toMatchObject({ name: "Support Lead", role: "ADMIN", isActive: true });

    const deactivated = await request(app)
      .patch(`/api/v1/users/${targetId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ isActive: false });
    expect(deactivated.status).toBe(200);
    expect(deactivated.body.user.isActive).toBe(false);

    const loginAfter = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "agent@example.com", password: PASSWORD });
    expect(loginAfter.status).toBe(401);

    const refreshAfter = await request(app).post("/api/v1/auth/refresh").set("Cookie", targetCookie[0] ?? "");
    expect(refreshAfter.status).toBe(401);
  });

  it("protects the last active admin and the admin's own access", async () => {
    const adminId = await createUser("admin@example.com", "ADMIN");
    const adminToken = await login("admin@example.com");

    const selfDemote = await request(app)
      .patch(`/api/v1/users/${adminId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ role: "AGENT" });
    expect(selfDemote.status).toBe(409);

    const selfDeactivate = await request(app)
      .patch(`/api/v1/users/${adminId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ isActive: false });
    expect(selfDeactivate.status).toBe(409);

    const otherAdminId = await createUser("other-admin@example.com", "ADMIN");
    const deactivateOther = await request(app)
      .patch(`/api/v1/users/${otherAdminId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ isActive: false });
    expect(deactivateOther.status).toBe(200);

    const agentId = await createUser("agent@example.com", "AGENT");
    const agentToken = await login("agent@example.com");
    const forbidden = await request(app)
      .patch(`/api/v1/users/${agentId}`)
      .set("Authorization", `Bearer ${agentToken}`)
      .send({ name: "Nope" });
    expect(forbidden.status).toBe(403);
  });

  it("resets a password and invalidates the previous one", async () => {
    await createUser("admin@example.com", "ADMIN");
    const targetId = await createUser("agent@example.com", "AGENT");
    const adminToken = await login("admin@example.com");
    await prisma.mfaChallenge.create({
      data: { userId: targetId, tokenHash: "pending-mfa-challenge", expiresAt: new Date(Date.now() + 60_000) },
    });
    await prisma.emailChangeToken.create({
      data: {
        userId: targetId,
        newEmail: "pending@example.com",
        tokenHash: "pending-email-change",
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    await prisma.passwordResetToken.create({
      data: { userId: targetId, tokenHash: "pending-reset", expiresAt: new Date(Date.now() + 60_000) },
    });

    const reset = await request(app)
      .post(`/api/v1/users/${targetId}/password`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ password: NEW_PASSWORD });
    expect(reset.status).toBe(204);
    expect(await prisma.mfaChallenge.count({ where: { userId: targetId } })).toBe(0);
    expect(await prisma.emailChangeToken.count({ where: { userId: targetId } })).toBe(0);
    expect(await prisma.passwordResetToken.count({ where: { userId: targetId } })).toBe(0);

    const oldLogin = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "agent@example.com", password: PASSWORD });
    expect(oldLogin.status).toBe(401);

    const newLogin = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "agent@example.com", password: NEW_PASSWORD });
    expect(newLogin.status).toBe(200);

    const weak = await request(app)
      .post(`/api/v1/users/${targetId}/password`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ password: "short" });
    expect(weak.status).toBe(422);

    const missing = await request(app)
      .patch("/api/v1/users/does-not-exist")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ name: "Ghost" });
    expect(missing.status).toBe(404);
  });
});

describe("branding", () => {
  it("serves public defaults and lets an admin rename the company", async () => {
    await createUser("admin@example.com", "ADMIN");
    const adminToken = await login("admin@example.com");

    const initial = await request(app).get("/api/v1/branding");
    expect(initial.status).toBe(200);
    expect(initial.body.branding).toMatchObject({ companyName: "SistemaTickets", logoUrl: null });

    const updated = await request(app)
      .put("/api/v1/branding")
      .set("Authorization", `Bearer ${adminToken}`)
      .field("companyName", "Acme Support");
    expect(updated.status).toBe(200);
    expect(updated.body.branding.companyName).toBe("Acme Support");

    const publicView = await request(app).get("/api/v1/branding");
    expect(publicView.body.branding.companyName).toBe("Acme Support");
  });

  it("uploads a PNG by magic bytes, serves it and replaces it safely", async () => {
    await createUser("admin@example.com", "ADMIN");
    const adminToken = await login("admin@example.com");

    const uploaded = await request(app)
      .put("/api/v1/branding")
      .set("Authorization", `Bearer ${adminToken}`)
      .attach("logo", PNG, { filename: "logo.png", contentType: "image/png" });
    expect(uploaded.status).toBe(200);
    expect(uploaded.body.branding.logoUrl).toMatch(/^\/branding\/logo\?v=\d+$/);
    expect(uploaded.body.branding.logoMime).toBe("image/png");

    const logoUrl = (uploaded.body.branding.logoUrl as string).split("?")[0];
    const logo = await request(app).get(`/api/v1${logoUrl}`);
    expect(logo.status).toBe(200);
    expect(logo.headers["content-type"]).toContain("image/png");
    expect(Buffer.from(logo.body)).toEqual(PNG);

    const second = await request(app)
      .put("/api/v1/branding")
      .set("Authorization", `Bearer ${adminToken}`)
      .attach("logo", PNG, { filename: "new.png", contentType: "image/png" });
    expect(second.status).toBe(200);
    expect(second.body.branding.logoUrl).not.toBe(uploaded.body.branding.logoUrl);

    const bad = await request(app)
      .put("/api/v1/branding")
      .set("Authorization", `Bearer ${adminToken}`)
      .attach("logo", Buffer.from("not really an image"), {
        filename: "fake.png",
        contentType: "image/png",
      });
    expect(bad.status).toBe(422);

    const agentId = await createUser("agent@example.com", "AGENT");
    expect(agentId).toBeTruthy();
    const agentToken = await login("agent@example.com");
    const forbidden = await request(app)
      .put("/api/v1/branding")
      .set("Authorization", `Bearer ${agentToken}`)
      .field("companyName", "Not allowed");
    expect(forbidden.status).toBe(403);
  });

  it("removes the logo and rejects a request without a name or file", async () => {
    await createUser("admin@example.com", "ADMIN");
    const adminToken = await login("admin@example.com");

    await request(app)
      .put("/api/v1/branding")
      .set("Authorization", `Bearer ${adminToken}`)
      .attach("logo", PNG, { filename: "logo.png", contentType: "image/png" });

    const removed = await request(app)
      .delete("/api/v1/branding/logo")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(removed.status).toBe(200);
    expect(removed.body.branding.logoUrl).toBeNull();

    const missing = await request(app).get("/api/v1/branding/logo");
    expect(missing.status).toBe(404);

    const empty = await request(app)
      .put("/api/v1/branding")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(empty.status).toBe(422);
  });
});
