import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { Express } from "express";
import { createApp } from "../../src/http/app.js";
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

function ticketPayload(overrides: Record<string, unknown> = {}) {
  return {
    title: "VPN keeps disconnecting",
    description: "The VPN drops every ten minutes on the finance laptop.",
    priority: "HIGH",
    category: "NETWORK",
    ...overrides,
  };
}

async function createTickets(ownerId: string, count: number): Promise<void> {
  for (let i = 1; i <= count; i += 1) {
    await prisma.ticket.create({
      data: {
        title: `Bulk ticket ${i}`,
        description: `Description for bulk ticket ${i}`,
        priority: "MEDIUM",
        category: "OTHER",
        dueAt: computeDueAt("MEDIUM"),
        createdById: ownerId,
      },
    });
  }
}

beforeEach(async () => {
  app = createApp();
  await cleanDb();
});

afterAll(async () => {
  await cleanDb();
  await prisma.$disconnect();
});

describe("POST /api/v1/tickets", () => {
  it("creates a ticket with the SLA window and an audit entry", async () => {
    await createUser("ana@example.com", "REQUESTER");
    const token = await login("ana@example.com");

    const response = await request(app)
      .post("/api/v1/tickets")
      .set("Authorization", `Bearer ${token}`)
      .send(ticketPayload());

    expect(response.status).toBe(201);
    const ticket = response.body.ticket;
    expect(ticket.reference).toMatch(/^TK-\d{4}$/);
    expect(ticket.status).toBe("OPEN");
    expect(ticket.createdBy.email).toBe("ana@example.com");

    const windowHours =
      (new Date(ticket.dueAt).getTime() - new Date(ticket.createdAt).getTime()) / 3_600_000;
    expect(windowHours).toBeCloseTo(8, 1);

    const activities = await prisma.activityLog.findMany({ where: { ticketId: ticket.id } });
    expect(activities).toHaveLength(1);
    expect(activities[0]?.action).toBe("TICKET_CREATED");
  });

  it("rejects a description that is too short", async () => {
    await createUser("ana@example.com", "REQUESTER");
    const token = await login("ana@example.com");

    const response = await request(app)
      .post("/api/v1/tickets")
      .set("Authorization", `Bearer ${token}`)
      .send(ticketPayload({ description: "short" }));

    expect(response.status).toBe(422);
  });
});

describe("GET /api/v1/tickets", () => {
  it("shows requesters only their own tickets", async () => {
    await createUser("ana@example.com", "REQUESTER", "Ana");
    await createUser("bruno@example.com", "REQUESTER", "Bruno");
    const ana = await login("ana@example.com");
    const bruno = await login("bruno@example.com");

    await request(app).post("/api/v1/tickets").set("Authorization", `Bearer ${ana}`).send(ticketPayload());
    await request(app)
      .post("/api/v1/tickets")
      .set("Authorization", `Bearer ${bruno}`)
      .send(ticketPayload({ title: "Bruno printer issue" }));

    const response = await request(app).get("/api/v1/tickets").set("Authorization", `Bearer ${ana}`);
    expect(response.status).toBe(200);
    expect(response.body.meta.total).toBe(1);
    expect(response.body.data[0].createdBy.email).toBe("ana@example.com");
  });

  it("shows agents every ticket", async () => {
    await createUser("ana@example.com", "REQUESTER");
    await createUser("agent@example.com", "AGENT");
    const ana = await login("ana@example.com");
    const agent = await login("agent@example.com");

    await request(app).post("/api/v1/tickets").set("Authorization", `Bearer ${ana}`).send(ticketPayload());

    const response = await request(app).get("/api/v1/tickets").set("Authorization", `Bearer ${agent}`);
    expect(response.body.meta.total).toBe(1);
  });

  it("paginates deterministically", async () => {
    const requesterId = await createUser("ana@example.com", "REQUESTER");
    await createTickets(requesterId, 25);
    const token = await login("ana@example.com");

    const page2 = await request(app)
      .get("/api/v1/tickets?page=2&pageSize=10&sort=number&order=asc")
      .set("Authorization", `Bearer ${token}`);

    expect(page2.status).toBe(200);
    expect(page2.body.data).toHaveLength(10);
    expect(page2.body.meta).toMatchObject({ page: 2, pageSize: 10, total: 25, totalPages: 3 });

    const page3 = await request(app)
      .get("/api/v1/tickets?page=3&pageSize=10&sort=number&order=asc")
      .set("Authorization", `Bearer ${token}`);
    expect(page3.body.data).toHaveLength(5);
  });

  it("filters by status, priority and text", async () => {
    const requesterId = await createUser("ana@example.com", "REQUESTER");
    await prisma.ticket.create({
      data: {
        title: "VPN keeps disconnecting",
        description: "Network issue on the finance laptop",
        priority: "URGENT",
        status: "IN_PROGRESS",
        category: "NETWORK",
        dueAt: computeDueAt("URGENT"),
        createdById: requesterId,
      },
    });
    await prisma.ticket.create({
      data: {
        title: "Printer offline",
        description: "The printer on floor 2 is offline",
        priority: "LOW",
        status: "OPEN",
        category: "HARDWARE",
        dueAt: computeDueAt("LOW"),
        createdById: requesterId,
      },
    });
    const token = await login("ana@example.com");

    const response = await request(app)
      .get("/api/v1/tickets?status=IN_PROGRESS&priority=URGENT&q=vpn")
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.meta.total).toBe(1);
    expect(response.body.data[0].title).toBe("VPN keeps disconnecting");
  });

  it("requires authentication", async () => {
    const response = await request(app).get("/api/v1/tickets");
    expect(response.status).toBe(401);
  });
});

describe("GET /api/v1/tickets/:id", () => {
  it("returns 404 when a requester asks for someone else's ticket", async () => {
    await createUser("ana@example.com", "REQUESTER");
    await createUser("bruno@example.com", "REQUESTER");
    const ana = await login("ana@example.com");
    const bruno = await login("bruno@example.com");

    const created = await request(app)
      .post("/api/v1/tickets")
      .set("Authorization", `Bearer ${bruno}`)
      .send(ticketPayload());

    const response = await request(app)
      .get(`/api/v1/tickets/${created.body.ticket.id as string}`)
      .set("Authorization", `Bearer ${ana}`);

    expect(response.status).toBe(404);
  });
});

describe("PATCH /api/v1/tickets/:id", () => {
  async function setupAgentTicket() {
    const requesterId = await createUser("ana@example.com", "REQUESTER");
    await createUser("agent@example.com", "AGENT");
    const agent = await login("agent@example.com");
    const ticket = await prisma.ticket.create({
      data: {
        title: "VPN keeps disconnecting",
        description: "Network issue on the finance laptop",
        priority: "HIGH",
        category: "NETWORK",
        dueAt: computeDueAt("HIGH"),
        createdById: requesterId,
      },
    });
    return { agent, ticket };
  }

  it("rejects an invalid status transition with the allowed list", async () => {
    const { agent, ticket } = await setupAgentTicket();

    const response = await request(app)
      .patch(`/api/v1/tickets/${ticket.id}`)
      .set("Authorization", `Bearer ${agent}`)
      .send({ status: "CLOSED" });

    expect(response.status).toBe(409);
    expect(response.body.error.details).toEqual({ allowed: ["IN_PROGRESS"] });
  });

  it("walks the lifecycle and timestamps each step", async () => {
    const { agent, ticket } = await setupAgentTicket();

    const inProgress = await request(app)
      .patch(`/api/v1/tickets/${ticket.id}`)
      .set("Authorization", `Bearer ${agent}`)
      .send({ status: "IN_PROGRESS" });
    expect(inProgress.status).toBe(200);

    const resolved = await request(app)
      .patch(`/api/v1/tickets/${ticket.id}`)
      .set("Authorization", `Bearer ${agent}`)
      .send({ status: "RESOLVED" });
    expect(resolved.body.ticket.resolvedAt).toBeTruthy();

    const closed = await request(app)
      .patch(`/api/v1/tickets/${ticket.id}`)
      .set("Authorization", `Bearer ${agent}`)
      .send({ status: "CLOSED" });
    expect(closed.body.ticket.closedAt).toBeTruthy();

    const activities = await prisma.activityLog.findMany({
      where: { ticketId: ticket.id, action: "STATUS_CHANGED" },
      orderBy: { createdAt: "asc" },
    });
    expect(activities.map((a) => `${a.fromValue}->${a.toValue}`)).toEqual([
      "OPEN->IN_PROGRESS",
      "IN_PROGRESS->RESOLVED",
      "RESOLVED->CLOSED",
    ]);
  });

  it("makes closed tickets immutable", async () => {
    const { agent, ticket } = await setupAgentTicket();
    await prisma.ticket.update({
      where: { id: ticket.id },
      data: { status: "CLOSED", closedAt: new Date() },
    });

    const response = await request(app)
      .patch(`/api/v1/tickets/${ticket.id}`)
      .set("Authorization", `Bearer ${agent}`)
      .send({ title: "New title" });

    expect(response.status).toBe(409);
    expect(response.body.error.message).toBe("Closed tickets cannot be changed");
  });

  it("only assigns to agents or admins", async () => {
    const { agent, ticket } = await setupAgentTicket();
    const requester = await prisma.user.findUniqueOrThrow({ where: { email: "ana@example.com" } });
    const agentUser = await prisma.user.findUniqueOrThrow({ where: { email: "agent@example.com" } });

    const invalid = await request(app)
      .patch(`/api/v1/tickets/${ticket.id}`)
      .set("Authorization", `Bearer ${agent}`)
      .send({ assignedToId: requester.id });
    expect(invalid.status).toBe(422);

    const valid = await request(app)
      .patch(`/api/v1/tickets/${ticket.id}`)
      .set("Authorization", `Bearer ${agent}`)
      .send({ assignedToId: agentUser.id });
    expect(valid.status).toBe(200);
    expect(valid.body.ticket.assignedTo.email).toBe("agent@example.com");
  });

  it("recalculates the due date when priority changes", async () => {
    const { agent, ticket } = await setupAgentTicket();

    const response = await request(app)
      .patch(`/api/v1/tickets/${ticket.id}`)
      .set("Authorization", `Bearer ${agent}`)
      .send({ priority: "URGENT" });

    expect(response.status).toBe(200);
    const hours =
      (new Date(response.body.ticket.dueAt).getTime() - new Date(ticket.createdAt).getTime()) /
      3_600_000;
    expect(hours).toBeCloseTo(4, 1);
  });

  it("forbids requesters from patching", async () => {
    const { ticket } = await setupAgentTicket();
    const requester = await login("ana@example.com");

    const response = await request(app)
      .patch(`/api/v1/tickets/${ticket.id}`)
      .set("Authorization", `Bearer ${requester}`)
      .send({ title: "Let me change this" });

    expect(response.status).toBe(403);
  });
});

describe("GET /api/v1/tickets/stats", () => {
  it("reports counts, overdue tickets and average resolution time", async () => {
    const requesterId = await createUser("ana@example.com", "REQUESTER");
    await createUser("agent@example.com", "AGENT");
    const agent = await login("agent@example.com");

    const resolvedAt = new Date();
    const createdAt = new Date(resolvedAt.getTime() - 2 * 3_600_000);

    await prisma.ticket.create({
      data: {
        title: "Resolved ticket",
        description: "Already resolved for the stats test",
        priority: "LOW",
        status: "RESOLVED",
        category: "OTHER",
        dueAt: computeDueAt("LOW", createdAt),
        createdAt,
        resolvedAt,
        createdById: requesterId,
      },
    });
    await prisma.ticket.create({
      data: {
        title: "Overdue ticket",
        description: "This one is past its due date",
        priority: "URGENT",
        status: "OPEN",
        category: "NETWORK",
        dueAt: new Date(Date.now() - 3_600_000),
        createdById: requesterId,
      },
    });

    const response = await request(app)
      .get("/api/v1/tickets/stats")
      .set("Authorization", `Bearer ${agent}`);

    expect(response.status).toBe(200);
    expect(response.body.stats.total).toBe(2);
    expect(response.body.stats.byStatus).toMatchObject({ RESOLVED: 1, OPEN: 1 });
    expect(response.body.stats.overdue).toBe(1);
    expect(response.body.stats.avgResolutionHours).toBeCloseTo(2, 1);
  });

  it("forbids requesters from seeing global stats", async () => {
    await createUser("ana@example.com", "REQUESTER");
    const token = await login("ana@example.com");

    const response = await request(app)
      .get("/api/v1/tickets/stats")
      .set("Authorization", `Bearer ${token}`);
    expect(response.status).toBe(403);
  });
});
