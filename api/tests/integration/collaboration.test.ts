import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { Express } from "express";
import { createApp } from "../../src/http/app.js";
import { config } from "../../src/infra/config.js";
import { prisma } from "../../src/infra/db.js";
import { hashPassword } from "../../src/infra/security/passwords.js";
import { computeDueAt } from "../../src/domain/sla.js";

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
  name = email,
): Promise<string> {
  const user = await prisma.user.create({
    data: { email, name, role, passwordHash: await hashPassword(PASSWORD) },
    select: { id: true },
  });
  return user.id;
}

async function login(email: string): Promise<string> {
  const response = await request(app)
    .post("/api/v1/auth/login")
    .send({ email, password: PASSWORD });
  expect(response.status).toBe(200);
  return response.body.accessToken as string;
}

async function createTicket(ownerId: string, overrides: Record<string, unknown> = {}) {
  return prisma.ticket.create({
    data: {
      title: "VPN keeps disconnecting",
      description: "Network issue on the finance laptop",
      priority: "HIGH",
      category: "NETWORK",
      dueAt: computeDueAt("HIGH"),
      createdById: ownerId,
      ...overrides,
    },
  });
}

const pause = () => new Promise((resolve) => setTimeout(resolve, 10));

beforeEach(async () => {
  app = createApp();
  await cleanDb();
});

afterAll(async () => {
  await cleanDb();
  await prisma.$disconnect();
});

describe("comments", () => {
  it("lets a requester comment on their own ticket and records the activity", async () => {
    const requesterId = await createUser("ana@example.com", "REQUESTER", "Ana");
    const token = await login("ana@example.com");
    const ticket = await createTicket(requesterId);

    const response = await request(app)
      .post(`/api/v1/tickets/${ticket.id}/comments`)
      .set("Authorization", `Bearer ${token}`)
      .send({ body: "Any update on this?" });

    expect(response.status).toBe(201);
    expect(response.body.comment.body).toBe("Any update on this?");
    expect(response.body.comment.author.email).toBe("ana@example.com");

    const activities = await prisma.activityLog.findMany({ where: { ticketId: ticket.id } });
    expect(activities.some((a) => a.action === "COMMENT_ADDED")).toBe(true);
  });

  it("lists comments in chronological order", async () => {
    const requesterId = await createUser("ana@example.com", "REQUESTER");
    await createUser("agent@example.com", "AGENT");
    const requester = await login("ana@example.com");
    const agent = await login("agent@example.com");
    const ticket = await createTicket(requesterId);

    await request(app)
      .post(`/api/v1/tickets/${ticket.id}/comments`)
      .set("Authorization", `Bearer ${requester}`)
      .send({ body: "First message" });
    await pause();
    await request(app)
      .post(`/api/v1/tickets/${ticket.id}/comments`)
      .set("Authorization", `Bearer ${agent}`)
      .send({ body: "We are looking into it" });

    const response = await request(app)
      .get(`/api/v1/tickets/${ticket.id}/comments`)
      .set("Authorization", `Bearer ${requester}`);

    expect(response.status).toBe(200);
    expect(response.body.comments.map((c: { body: string }) => c.body)).toEqual([
      "First message",
      "We are looking into it",
    ]);
  });

  it("hides other requesters' tickets behind a 404", async () => {
    const anaId = await createUser("ana@example.com", "REQUESTER");
    await createUser("bruno@example.com", "REQUESTER");
    const bruno = await login("bruno@example.com");
    const ticket = await createTicket(anaId);

    const read = await request(app)
      .get(`/api/v1/tickets/${ticket.id}/comments`)
      .set("Authorization", `Bearer ${bruno}`);
    expect(read.status).toBe(404);

    const write = await request(app)
      .post(`/api/v1/tickets/${ticket.id}/comments`)
      .set("Authorization", `Bearer ${bruno}`)
      .send({ body: "Trying to sneak in" });
    expect(write.status).toBe(404);
  });

  it("rejects comments on closed tickets", async () => {
    const requesterId = await createUser("ana@example.com", "REQUESTER");
    const token = await login("ana@example.com");
    const ticket = await createTicket(requesterId, { status: "CLOSED", closedAt: new Date() });

    const response = await request(app)
      .post(`/api/v1/tickets/${ticket.id}/comments`)
      .set("Authorization", `Bearer ${token}`)
      .send({ body: "One more thing" });

    expect(response.status).toBe(409);
  });
});

describe("activity timeline", () => {
  it("shows creation, status changes and comments in order", async () => {
    await createUser("ana@example.com", "REQUESTER", "Ana");
    await createUser("agent@example.com", "AGENT", "Bruno");
    const requester = await login("ana@example.com");
    const agent = await login("agent@example.com");

    const created = await request(app)
      .post("/api/v1/tickets")
      .set("Authorization", `Bearer ${requester}`)
      .send({
        title: "VPN keeps disconnecting",
        description: "Network issue on the finance laptop",
        priority: "HIGH",
        category: "NETWORK",
      });
    const id = created.body.ticket.id as string;

    await pause();
    await request(app)
      .patch(`/api/v1/tickets/${id}`)
      .set("Authorization", `Bearer ${agent}`)
      .send({ status: "IN_PROGRESS" });
    await pause();
    await request(app)
      .post(`/api/v1/tickets/${id}/comments`)
      .set("Authorization", `Bearer ${agent}`)
      .send({ body: "Looking into it now" });

    const response = await request(app)
      .get(`/api/v1/tickets/${id}/activity`)
      .set("Authorization", `Bearer ${requester}`);

    expect(response.status).toBe(200);
    expect(response.body.activities.map((a: { action: string }) => a.action)).toEqual([
      "TICKET_CREATED",
      "STATUS_CHANGED",
      "COMMENT_ADDED",
    ]);
    const status = response.body.activities[1];
    expect(status).toMatchObject({ fromValue: "OPEN", toValue: "IN_PROGRESS" });
    expect(status.actor.name).toBe("Bruno");
  });
});

describe("CSV export", () => {
  it("exports tickets with proper escaping", async () => {
    const requesterId = await createUser("ana@example.com", "REQUESTER");
    await createUser("agent@example.com", "AGENT");
    const agent = await login("agent@example.com");
    await createTicket(requesterId, { title: 'Printer, "floor 2"' });

    const response = await request(app)
      .get("/api/v1/tickets/export.csv")
      .set("Authorization", `Bearer ${agent}`);

    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toContain("text/csv");
    expect(response.headers["content-disposition"]).toContain("attachment");
    expect(response.headers["x-export-rows"]).toBe("1");

    const csv = String(response.text).replace(/^\uFEFF/, "");
    expect(csv.split("\r\n")[0]).toBe(
      "Reference,Title,Status,Priority,Category,Created by,Assigned to,Created at,Due at,Resolved at,Closed at",
    );
    expect(csv).toContain('"Printer, ""floor 2"""');
  });

  it("forbids requesters from exporting", async () => {
    await createUser("ana@example.com", "REQUESTER");
    const token = await login("ana@example.com");

    const response = await request(app)
      .get("/api/v1/tickets/export.csv")
      .set("Authorization", `Bearer ${token}`);
    expect(response.status).toBe(403);
  });
});

describe("OpenAPI", () => {
  it("serves a valid document covering the main paths", async () => {
    const response = await request(app).get("/api/v1/openapi.json");
    expect(response.status).toBe(200);
    expect(response.body.openapi).toBe("3.0.3");
    expect(response.body.info.title).toBe("SistemaTickets API");
    expect(Object.keys(response.body.paths)).toEqual(
      expect.arrayContaining([
        "/api/v1/auth/login",
        "/api/v1/auth/mfa",
        "/api/v1/auth/mfa/setup",
        "/api/v1/auth/mfa/enable",
        "/api/v1/auth/mfa/verify",
        "/api/v1/auth/mfa/disable",
        "/api/v1/auth/mfa/recovery-codes",
        "/api/v1/auth/me/locale",
        "/api/v1/auth/email-change/request",
        "/api/v1/auth/email-change/confirm",
        "/api/v1/auth/password-reset/request",
        "/api/v1/auth/password-reset/confirm",
        "/api/v1/users/{id}",
        "/api/v1/users/{id}/password",
        "/api/v1/branding",
        "/api/v1/branding/logo",
        "/api/v1/email",
        "/api/v1/email/test",
        "/api/v1/tickets/{id}/attachments",
        "/api/v1/attachments/{id}/download",
        "/api/v1/tickets",
        "/api/v1/tickets/{id}",
        "/api/v1/tickets/{id}/comments",
      ]),
    );
    expect(response.body.components.securitySchemes.bearerAuth.scheme).toBe("bearer");
    expect(response.body.servers[0].url).toBe("/");
  });

  it("serves the Swagger UI page", async () => {
    const response = await request(app).get("/api/v1/docs");
    expect(response.status).toBe(200);
    expect(response.text).toContain("swagger-ui");
  });

  it("serves a syntactically valid Swagger init script", async () => {
    const response = await request(app).get("/api/v1/docs-init.js");
    expect(response.status).toBe(200);
    expect(response.text).toContain("persistAuthorization: true");
    expect(response.text).toContain("tryItOutEnabled: true");
  });

  it("can be disabled for private deployments", async () => {
    const original = config.apiDocsEnabled;
    config.apiDocsEnabled = false;
    try {
      const privateApp = createApp();
      const response = await request(privateApp).get("/api/v1/docs");
      expect(response.status).toBe(404);
    } finally {
      config.apiDocsEnabled = original;
    }
  });
});
