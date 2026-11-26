import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { Express } from "express";
import { createApp } from "../../src/http/app.js";
import { config } from "../../src/infra/config.js";
import { prisma } from "../../src/infra/db.js";
import { hashPassword } from "../../src/infra/security/passwords.js";

const PASSWORD = "StrongPass123!";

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
}

async function createUser(
  email: string,
  role: "ADMIN" | "AGENT" | "REQUESTER",
  name = "Test User",
  isActive = true,
): Promise<string> {
  const user = await prisma.user.create({
    data: { email, name, role, isActive, passwordHash: await hashPassword(PASSWORD) },
    select: { id: true },
  });
  return user.id;
}

async function loginAs(email: string): Promise<{ accessToken: string; cookie: string }> {
  const response = await request(app).post("/api/v1/auth/login").send({ email, password: PASSWORD });
  expect(response.status).toBe(200);
  const cookie = (response.headers["set-cookie"] as unknown as string[])[0];
  if (!cookie) throw new Error("login did not set a refresh cookie");
  return { accessToken: response.body.accessToken as string, cookie };
}

beforeEach(async () => {
  app = createApp();
  await cleanDb();
});

afterAll(async () => {
  await cleanDb();
  await prisma.$disconnect();
});

describe("POST /api/v1/auth/register", () => {
  it("creates a requester and never returns the password hash", async () => {
    const response = await request(app).post("/api/v1/auth/register").send({
      name: "Ana Requester",
      email: "Ana@Example.com",
      password: PASSWORD,
    });

    expect(response.status).toBe(201);
    expect(response.body.user).toMatchObject({ email: "ana@example.com", role: "REQUESTER" });
    expect(response.body.user).not.toHaveProperty("passwordHash");
  });

  it("rejects a weak password with a helpful message", async () => {
    const response = await request(app).post("/api/v1/auth/register").send({
      name: "Ana Requester",
      email: "ana@example.com",
      password: "short",
    });

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("rejects a duplicate email", async () => {
    await createUser("dup@example.com", "REQUESTER");
    const response = await request(app).post("/api/v1/auth/register").send({
      name: "Dup",
      email: "dup@example.com",
      password: PASSWORD,
    });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("CONFLICT");
  });

  it("can be disabled for private deployments", async () => {
    const original = config.allowPublicRegistration;
    config.allowPublicRegistration = false;
    try {
      const response = await request(app).post("/api/v1/auth/register").send({
        name: "Ana Requester",
        email: "ana@example.com",
        password: PASSWORD,
      });

      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe("FORBIDDEN");
    } finally {
      config.allowPublicRegistration = original;
    }
  });
});

describe("CORS boundary", () => {
  it("does not reflect a disallowed browser origin", async () => {
    const response = await request(app)
      .get("/api/v1/branding")
      .set("Origin", "https://evil.example");

    expect(response.status).toBe(200);
    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
  });
});

describe("POST /api/v1/auth/login", () => {
  it("rejects a wrong password without revealing which field failed", async () => {
    await createUser("agent@example.com", "AGENT");
    const response = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "agent@example.com", password: "WrongPass123" });

    expect(response.status).toBe(401);
    expect(response.body.error.message).toBe("Invalid email or password");
  });

  it("rejects inactive accounts", async () => {
    await createUser("off@example.com", "AGENT", "Off", false);
    const response = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "off@example.com", password: PASSWORD });

    expect(response.status).toBe(401);
  });

  it("sets an httpOnly refresh cookie and returns an access token", async () => {
    await createUser("agent@example.com", "AGENT");
    const response = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "agent@example.com", password: PASSWORD });

    expect(response.status).toBe(200);
    expect(response.body.accessToken).toEqual(expect.any(String));
    const cookie = (response.headers["set-cookie"] as unknown as string[])[0];
    expect(cookie).toContain("st_refresh=");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Path=/api/v1/auth");
  });
});

describe("GET /api/v1/auth/me", () => {
  it("returns the current user for a valid access token", async () => {
    await createUser("agent@example.com", "AGENT");
    const { accessToken } = await loginAs("agent@example.com");

    const response = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${accessToken}`);

    expect(response.status).toBe(200);
    expect(response.body.user.email).toBe("agent@example.com");
  });

  it("rejects missing and malformed tokens", async () => {
    const missing = await request(app).get("/api/v1/auth/me");
    expect(missing.status).toBe(401);

    const malformed = await request(app).get("/api/v1/auth/me").set("Authorization", "Bearer nope");
    expect(malformed.status).toBe(401);
    expect(malformed.body.error.code).toBe("UNAUTHORIZED");
  });
});

describe("POST /api/v1/auth/refresh", () => {
  it("rotates the refresh token", async () => {
    await createUser("agent@example.com", "AGENT");
    const first = await loginAs("agent@example.com");

    const refreshed = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Cookie", first.cookie);

    expect(refreshed.status).toBe(200);
    const rotatedCookie = (refreshed.headers["set-cookie"] as unknown as string[])[0];
    expect(rotatedCookie).toBeDefined();
    expect(rotatedCookie).not.toBe(first.cookie);

    const me = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${refreshed.body.accessToken as string}`);
    expect(me.status).toBe(200);
  });

  it("detects reuse of a rotated token and revokes the whole family", async () => {
    await createUser("agent@example.com", "AGENT");
    const first = await loginAs("agent@example.com");

    const rotated = await request(app).post("/api/v1/auth/refresh").set("Cookie", first.cookie);
    expect(rotated.status).toBe(200);

    const replay = await request(app).post("/api/v1/auth/refresh").set("Cookie", first.cookie);
    expect(replay.status).toBe(401);
    expect(replay.body.error.message).toBe("Refresh token reuse detected");

    const rotatedCookie = (rotated.headers["set-cookie"] as unknown as string[])[0];
    if (!rotatedCookie) throw new Error("refresh did not rotate the cookie");
    const afterRevoke = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Cookie", rotatedCookie);
    expect(afterRevoke.status).toBe(401);
  });
});

describe("POST /api/v1/auth/logout", () => {
  it("revokes the refresh token", async () => {
    await createUser("agent@example.com", "AGENT");
    const { cookie } = await loginAs("agent@example.com");

    const logout = await request(app).post("/api/v1/auth/logout").set("Cookie", cookie);
    expect(logout.status).toBe(204);

    const refresh = await request(app).post("/api/v1/auth/refresh").set("Cookie", cookie);
    expect(refresh.status).toBe(401);
  });
});

describe("users API (RBAC)", () => {
  it("forbids a requester from creating users", async () => {
    await createUser("requester@example.com", "REQUESTER");
    const { accessToken } = await loginAs("requester@example.com");

    const response = await request(app)
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ name: "New Agent", email: "new@example.com", password: PASSWORD, role: "AGENT" });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("FORBIDDEN");
  });

  it("lets an admin create an agent", async () => {
    await createUser("admin@example.com", "ADMIN");
    const { accessToken } = await loginAs("admin@example.com");

    const response = await request(app)
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ name: "New Agent", email: "new@example.com", password: PASSWORD, role: "AGENT" });

    expect(response.status).toBe(201);
    expect(response.body.user.role).toBe("AGENT");
  });

  it("lets an agent list users but not create them", async () => {
    await createUser("agent@example.com", "AGENT");
    await createUser("other@example.com", "REQUESTER", "Other");
    const { accessToken } = await loginAs("agent@example.com");

    const list = await request(app)
      .get("/api/v1/users")
      .set("Authorization", `Bearer ${accessToken}`);
    expect(list.status).toBe(200);
    expect(list.body.users).toHaveLength(2);

    const create = await request(app)
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ name: "X", email: "x@example.com", password: PASSWORD, role: "AGENT" });
    expect(create.status).toBe(403);
  });
});
