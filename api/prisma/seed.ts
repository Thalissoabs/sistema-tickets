import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";
import { computeDueAt } from "../src/domain/sla.js";
import { logger } from "../src/infra/logger.js";

const prisma = new PrismaClient();

// Demo-only credentials. They are intentionally simple and bypass passwordIssues;
// every password created or changed through the API must pass the strong policy.
const passwords = {
  admin: process.env.SEED_ADMIN_PASSWORD ?? "admin12345",
  agent: process.env.SEED_AGENT_PASSWORD ?? "agent12345",
  requester: process.env.SEED_REQUESTER_PASSWORD ?? "requester12345",
};

async function upsertUser(email: string, name: string, password: string, role: "ADMIN" | "AGENT" | "REQUESTER") {
  const passwordHash = await bcrypt.hash(password, 10);
  return prisma.user.upsert({
    where: { email },
    update: { name, role, passwordHash },
    create: { email, name, passwordHash, role },
  });
}

async function main(): Promise<void> {
  const admin = await upsertUser(
    process.env.SEED_ADMIN_EMAIL ?? "admin@tickets.local",
    "Admin",
    passwords.admin,
    "ADMIN",
  );
  const agent = await upsertUser(
    process.env.SEED_AGENT_EMAIL ?? "agent@tickets.local",
    "Agent",
    passwords.agent,
    "AGENT",
  );
  const requester = await upsertUser(
    process.env.SEED_REQUESTER_EMAIL ?? "requester@tickets.local",
    "Requester",
    passwords.requester,
    "REQUESTER",
  );

  const existing = await prisma.ticket.count();
  if (existing > 0) {
    logger.info({ existing }, "Tickets already exist — skipping demo tickets");
    return;
  }

  const demo = [
    { title: "VPN disconnects every 10 minutes", priority: "HIGH" as const, category: "NETWORK" as const },
    { title: "Outlook cannot send attachments over 10 MB", priority: "MEDIUM" as const, category: "SOFTWARE" as const },
    { title: "New laptop setup for finance team", priority: "LOW" as const, category: "HARDWARE" as const },
    { title: "Locked out of Microsoft 365 account", priority: "URGENT" as const, category: "ACCESS" as const },
    { title: "Shared drive permissions for HR", priority: "MEDIUM" as const, category: "ACCESS" as const },
  ];

  for (const item of demo) {
    const ticket = await prisma.ticket.create({
      data: {
        title: item.title,
        description: `Demo ticket: ${item.title}. Created by the seed script.`,
        priority: item.priority,
        category: item.category,
        dueAt: computeDueAt(item.priority),
        createdById: requester.id,
        assignedToId: item.priority === "URGENT" ? agent.id : null,
        activities: {
          create: { actorId: requester.id, action: "TICKET_CREATED", toValue: "OPEN" },
        },
      },
    });
    await prisma.comment.create({
      data: {
        ticketId: ticket.id,
        authorId: agent.id,
        body: "Thanks for reporting — we are looking into it.",
      },
    });
  }

  logger.info({ tickets: demo.length, admin: admin.email, agent: agent.email }, "Seed completed");
}

main()
  .catch((error) => {
    logger.error({ err: error }, "Seed failed");
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
