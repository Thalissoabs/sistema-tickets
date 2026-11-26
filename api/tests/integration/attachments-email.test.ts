import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import type { Express } from "express";
import { existsSync, rmSync } from "node:fs";
import { createApp } from "../../src/http/app.js";
import { prisma } from "../../src/infra/db.js";
import { hashPassword } from "../../src/infra/security/passwords.js";
import { processEmailOutbox } from "../../src/application/email-service.js";

const { sendMailMock } = vi.hoisted(() => ({ sendMailMock: vi.fn() }));
vi.mock("nodemailer", () => ({
  default: {
    createTransport: () => ({ sendMail: sendMailMock }),
  },
}));

const PASSWORD = "StrongPass123!";
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=",
  "base64",
);
const PDF = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF");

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
): Promise<string> {
  const user = await prisma.user.create({
    data: {
      email,
      name: email.split("@")[0] ?? "User",
      role,
      passwordHash: await hashPassword(PASSWORD),
    },
    select: { id: true },
  });
  return user.id;
}

async function login(email: string): Promise<string> {
  const response = await request(app).post("/api/v1/auth/login").send({ email, password: PASSWORD });
  expect(response.status).toBe(200);
  return response.body.accessToken as string;
}

async function createTicket(token: string, title = "Printer and VPN issue"): Promise<string> {
  const response = await request(app)
    .post("/api/v1/tickets")
    .set("Authorization", `Bearer ${token}`)
    .send({
      title,
      description: "This description is long enough to create a ticket.",
      priority: "MEDIUM",
      category: "OTHER",
    });
  expect(response.status).toBe(201);
  return response.body.ticket.id as string;
}

function upload(
  token: string,
  ticketId: string,
  files: Array<{ name: string; buffer: Buffer }>,
  commentId?: string,
) {
  let pending = request(app)
    .post(`/api/v1/tickets/${ticketId}/attachments`)
    .set("Authorization", `Bearer ${token}`);

  for (const file of files) {
    pending = pending.attach("files", file.buffer, { filename: file.name });
  }
  if (commentId) pending = pending.field("commentId", commentId);
  return pending;
}

async function configureEmail(adminToken: string, enabled = true) {
  const response = await request(app)
    .put("/api/v1/email")
    .set("Authorization", `Bearer ${adminToken}`)
    .send({
      enabled,
      host: "smtp.example.test",
      port: 587,
      secure: "starttls",
      username: "",
      fromName: "Support",
      fromEmail: "support@example.test",
      replyTo: "",
    });
  expect(response.status).toBe(200);
  return response.body.email;
}

beforeEach(async () => {
  app = createApp();
  await cleanDb();
  sendMailMock.mockReset();
  sendMailMock.mockResolvedValue({ messageId: "test-message" });
});

afterAll(async () => {
  await cleanDb();
  await prisma.$disconnect();
});

describe("ticket attachments", () => {
  it("uploads, lists and protects a ticket attachment", async () => {
    await createUser("requester@example.com", "REQUESTER");
    await createUser("other@example.com", "REQUESTER");
    const requesterToken = await login("requester@example.com");
    const otherToken = await login("other@example.com");
    const ticketId = await createTicket(requesterToken);

    const uploaded = await upload(requesterToken, ticketId, [
      { name: "screenshot.png", buffer: PNG },
    ]);
    expect(uploaded.status).toBe(201);
    expect(uploaded.body.attachments[0]).toMatchObject({
      originalName: "screenshot.png",
      mimeType: "image/png",
      size: PNG.length,
    });
    const attachmentId = uploaded.body.attachments[0].id as string;

    const ticket = await request(app)
      .get(`/api/v1/tickets/${ticketId}`)
      .set("Authorization", `Bearer ${requesterToken}`);
    expect(ticket.status).toBe(200);
    expect(ticket.body.ticket.attachments).toHaveLength(1);

    const download = await request(app)
      .get(`/api/v1/attachments/${attachmentId}/download`)
      .set("Authorization", `Bearer ${requesterToken}`);
    expect(download.status).toBe(200);
    expect(download.headers["content-type"]).toContain("image/png");
    expect(download.headers["content-disposition"]).toContain("screenshot.png");

    const forbidden = await request(app)
      .get(`/api/v1/attachments/${attachmentId}/download`)
      .set("Authorization", `Bearer ${otherToken}`);
    expect(forbidden.status).toBe(404);
  });

  it("accepts PDFs and comment attachments, rejects invalid bytes and enforces the limit", async () => {
    await createUser("requester@example.com", "REQUESTER");
    const token = await login("requester@example.com");
    const ticketId = await createTicket(token);

    const comment = await request(app)
      .post(`/api/v1/tickets/${ticketId}/comments`)
      .set("Authorization", `Bearer ${token}`)
      .send({ body: "Here is the document." });
    expect(comment.status).toBe(201);

    const commentUpload = await upload(
      token,
      ticketId,
      [{ name: "nota.pdf", buffer: PDF }],
      comment.body.comment.id as string,
    );
    expect(commentUpload.status).toBe(201);

    const comments = await request(app)
      .get(`/api/v1/tickets/${ticketId}/comments`)
      .set("Authorization", `Bearer ${token}`);
    expect(comments.body.comments[0].attachments).toHaveLength(1);

    const invalid = await upload(token, ticketId, [
      { name: "logo.svg", buffer: Buffer.from("<svg></svg>") },
    ]);
    expect(invalid.status).toBe(422);

    const maxed = await createTicket(token, "Limit test ticket");
    const five = await upload(
      token,
      maxed,
      Array.from({ length: 5 }, (_, index) => ({
        name: `file-${index}.png`,
        buffer: PNG,
      })),
    );
    expect(five.status).toBe(201);

    const sixth = await upload(token, maxed, [{ name: "one-too-many.png", buffer: PNG }]);
    expect(sixth.status).toBe(422);
    expect(sixth.body.error.message).toContain("at most 5");
  });
});

describe("email settings and notifications", () => {
  it("saves SMTP settings without returning or storing the plaintext password", async () => {
    await createUser("admin@example.com", "ADMIN");
    const token = await login("admin@example.com");

    const response = await request(app)
      .put("/api/v1/email")
      .set("Authorization", `Bearer ${token}`)
      .send({
        enabled: true,
        host: "smtp.example.test",
        port: 587,
        secure: "starttls",
        username: "mailer",
        password: "very-secret-password",
        fromName: "Support",
        fromEmail: "support@example.test",
      });

    expect(response.status).toBe(200);
    expect(response.body.email).toMatchObject({
      enabled: true,
      passwordConfigured: true,
    });
    expect(JSON.stringify(response.body)).not.toContain("very-secret-password");

    const stored = await prisma.appSettings.findUnique({ where: { id: 1 } });
    expect(stored?.smtpPasswordEncrypted).toBeTruthy();
    expect(stored?.smtpPasswordEncrypted).not.toContain("very-secret-password");

    const settings = await request(app)
      .get("/api/v1/email")
      .set("Authorization", `Bearer ${token}`);
    expect(settings.status).toBe(200);
    expect(settings.body.email.passwordConfigured).toBe(true);
  });

  it("sends a test email to the logged-in admin", async () => {
    await createUser("admin@example.com", "ADMIN");
    const token = await login("admin@example.com");
    await configureEmail(token);

    const response = await request(app)
      .post("/api/v1/email/test")
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.to).toBe("admin@example.com");
    expect(sendMailMock).toHaveBeenCalledTimes(1);
  });

  it("queues notifications and delivers them from the outbox", async () => {
    await createUser("admin@example.com", "ADMIN");
    await createUser("agent@example.com", "AGENT");
    await createUser("requester@example.com", "REQUESTER");
    const adminToken = await login("admin@example.com");
    const requesterToken = await login("requester@example.com");
    await configureEmail(adminToken);

    const ticketId = await createTicket(requesterToken);
    let outbox = await prisma.emailOutbox.findMany({ orderBy: { createdAt: "asc" } });
    expect(outbox).toHaveLength(1);
    expect(outbox[0]?.to).toBe("requester@example.com");

    const agent = await prisma.user.findUniqueOrThrow({ where: { email: "agent@example.com" } });
    const assigned = await request(app)
      .patch(`/api/v1/tickets/${ticketId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ assignedToId: agent.id });
    expect(assigned.status).toBe(200);

    outbox = await prisma.emailOutbox.findMany({ orderBy: { createdAt: "asc" } });
    expect(outbox).toHaveLength(2);
    expect(outbox[1]?.to).toBe("agent@example.com");

    const comment = await request(app)
      .post(`/api/v1/tickets/${ticketId}/comments`)
      .set("Authorization", `Bearer ${requesterToken}`)
      .send({ body: "A new detail for the agent." });
    expect(comment.status).toBe(201);

    outbox = await prisma.emailOutbox.findMany({ orderBy: { createdAt: "asc" } });
    expect(outbox).toHaveLength(3);
    expect(outbox[2]?.to).toBe("agent@example.com");

    const sent = await processEmailOutbox();
    expect(sent).toBe(3);
    expect(sendMailMock).toHaveBeenCalledTimes(3);
    expect(await prisma.emailOutbox.count({ where: { status: "SENT" } })).toBe(3);
  });

  it("localizes ticket notifications for the recipient", async () => {
    await createUser("admin@example.com", "ADMIN");
    await createUser("requester@example.com", "REQUESTER");
    await prisma.user.update({
      where: { email: "requester@example.com" },
      data: { locale: "pt-BR" },
    });
    const adminToken = await login("admin@example.com");
    const requesterToken = await login("requester@example.com");
    await configureEmail(adminToken);

    await createTicket(requesterToken);
    const message = await prisma.emailOutbox.findFirstOrThrow();
    expect(message.subject).toContain("Recebemos seu chamado");
    expect(message.text).toContain("Olá requester");
    expect(message.text).toContain("foi recebido");
  });

  it("does not queue notifications when email is disabled", async () => {
    await createUser("requester@example.com", "REQUESTER");
    const token = await login("requester@example.com");

    await createTicket(token);
    expect(await prisma.emailOutbox.count()).toBe(0);
  });
});
