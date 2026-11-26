import type { Prisma, Role } from "@prisma/client";
import { prisma } from "../infra/db.js";
import { computeDueAt, formatTicketNumber } from "../domain/sla.js";
import { toCsv } from "../domain/csv.js";
import { assertTransition, timestampsFor } from "../domain/ticket-status.js";
import { ConflictError, NotFoundError, UnprocessableError } from "../http/errors.js";
import { attachmentSelect, serializeAttachment } from "./attachment-view.js";
import { notifyTicketCreated, notifyTicketUpdated } from "./email-service.js";
import { logger } from "../infra/logger.js";
import type { z } from "zod";
import type {
  createTicketSchema,
  exportQuerySchema,
  listTicketsQuerySchema,
  updateTicketSchema,
} from "../http/schemas/ticket.js";

const userSelect = { id: true, name: true, email: true } as const;

const ticketInclude = {
  createdBy: { select: userSelect },
  assignedTo: { select: userSelect },
} as const;

const ticketDetailInclude = {
  ...ticketInclude,
  attachments: {
    where: { commentId: null },
    orderBy: { createdAt: "asc" },
    select: attachmentSelect,
  },
} as const;

type TicketWithRelations = Prisma.TicketGetPayload<{ include: typeof ticketInclude }>;
type TicketDetail = Prisma.TicketGetPayload<{ include: typeof ticketDetailInclude }>;

/**
 * Adds the human-readable reference and serializes attachment rows for API responses.
 */
export function serializeTicket(ticket: TicketWithRelations | TicketDetail) {
  const base = { ...ticket, reference: formatTicketNumber(ticket.number) };
  return "attachments" in ticket
    ? { ...base, attachments: ticket.attachments.map(serializeAttachment) }
    : base;
}

export interface Actor {
  id: string;
  role: Role;
}

async function assertAssignable(userId: string): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, isActive: true },
  });

  if (!user?.isActive) throw new UnprocessableError("Assignee does not exist or is inactive");
  if (user.role === "REQUESTER") {
    throw new UnprocessableError("Tickets can only be assigned to agents or admins");
  }
}

/**
 * Creates the ticket and its activity row in one transaction, then queues email.
 */
export async function createTicket(
  input: z.infer<typeof createTicketSchema>,
  actor: Actor,
) {
  if (input.assignedToId) await assertAssignable(input.assignedToId);

  const dueAt = computeDueAt(input.priority);
  const ticket = await prisma.$transaction(async (tx) => {
    const created = await tx.ticket.create({
      data: {
        title: input.title,
        description: input.description,
        priority: input.priority,
        category: input.category,
        dueAt,
        createdById: actor.id,
        assignedToId: input.assignedToId ?? null,
      },
      include: ticketInclude,
    });

    await tx.activityLog.create({
      data: {
        ticketId: created.id,
        actorId: actor.id,
        action: "TICKET_CREATED",
        toValue: created.status,
      },
    });

    return created;
  });

  await notifyTicketCreated(ticket.id).catch((error) => {
    logger.error({ err: error, ticketId: ticket.id }, "Could not queue ticket-created email");
  });

  return serializeTicket(ticket);
}

function buildWhere(
  actor: Actor,
  filters: Pick<
    z.infer<typeof listTicketsQuerySchema>,
    "status" | "priority" | "category" | "assignedToId" | "q"
  >,
): Prisma.TicketWhereInput {
  const where: Prisma.TicketWhereInput = {};

  if (actor.role === "REQUESTER") where.createdById = actor.id;
  if (filters.status) where.status = filters.status;
  if (filters.priority) where.priority = filters.priority;
  if (filters.category) where.category = filters.category;
  if (filters.assignedToId) {
    where.assignedToId = filters.assignedToId === "me" ? actor.id : filters.assignedToId;
  }
  if (filters.q) {
    where.OR = [
      { title: { contains: filters.q, mode: "insensitive" } },
      { description: { contains: filters.q, mode: "insensitive" } },
    ];
  }

  return where;
}

/**
 * Builds the requester/staff scope before pagination so counts cannot leak other tickets.
 */
export async function listTickets(
  actor: Actor,
  filters: z.infer<typeof listTicketsQuerySchema>,
) {
  const where = buildWhere(actor, filters);
  const orderBy = { [filters.sort]: filters.order } as Prisma.TicketOrderByWithRelationInput;
  const skip = (filters.page - 1) * filters.pageSize;

  const [total, rows] = await prisma.$transaction([
    prisma.ticket.count({ where }),
    prisma.ticket.findMany({
      where,
      include: ticketInclude,
      orderBy,
      skip,
      take: filters.pageSize,
    }),
  ]);

  return {
    data: rows.map(serializeTicket),
    meta: {
      page: filters.page,
      pageSize: filters.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / filters.pageSize)),
    },
  };
}

/**
 * The single ticket ACL: requesters can only match tickets they created.
 */
export async function findTicketForActor(id: string, actor: Actor) {
  const ticket = await prisma.ticket.findFirst({
    where: { id, ...(actor.role === "REQUESTER" ? { createdById: actor.id } : {}) },
    include: ticketInclude,
  });

  if (!ticket) throw new NotFoundError("Ticket not found");
  return ticket;
}

/**
 * Reads a ticket with its attachments through the actor-scoped query.
 */
export async function getTicket(id: string, actor: Actor) {
  const ticket = await prisma.ticket.findFirst({
    where: { id, ...(actor.role === "REQUESTER" ? { createdById: actor.id } : {}) },
    include: ticketDetailInclude,
  });

  if (!ticket) throw new NotFoundError("Ticket not found");
  return serializeTicket(ticket);
}

/**
 * Applies the state machine and writes status/assignment activity in one transaction.
 */
export async function updateTicket(
  id: string,
  input: z.infer<typeof updateTicketSchema>,
  actor: Actor,
) {
  const current = await prisma.ticket.findUnique({ where: { id } });
  if (!current) throw new NotFoundError("Ticket not found");
  if (current.status === "CLOSED") throw new ConflictError("Closed tickets cannot be changed");

  const data: Prisma.TicketUpdateInput = {};
  const activities: Prisma.ActivityLogCreateManyInput[] = [];
  let statusChange: { from: string; to: string } | undefined;
  let assignmentChanged = false;

  if (input.status && input.status !== current.status) {
    assertTransition(current.status, input.status);
    Object.assign(data, { status: input.status, ...timestampsFor(input.status) });
    statusChange = { from: current.status, to: input.status };
    activities.push({
      ticketId: id,
      actorId: actor.id,
      action: "STATUS_CHANGED",
      fromValue: current.status,
      toValue: input.status,
    });
  }

  if (input.priority && input.priority !== current.priority) {
    data.priority = input.priority;
    data.dueAt = computeDueAt(input.priority, current.createdAt);
    activities.push({
      ticketId: id,
      actorId: actor.id,
      action: "PRIORITY_CHANGED",
      fromValue: current.priority,
      toValue: input.priority,
    });
  }

  if (input.assignedToId !== undefined && input.assignedToId !== current.assignedToId) {
    if (input.assignedToId) await assertAssignable(input.assignedToId);
    data.assignedTo = input.assignedToId ? { connect: { id: input.assignedToId } } : { disconnect: true };
    assignmentChanged = true;
    activities.push({
      ticketId: id,
      actorId: actor.id,
      action: "ASSIGNED",
      fromValue: current.assignedToId,
      toValue: input.assignedToId,
    });
  }

  const changedFields: string[] = [];
  if (input.title && input.title !== current.title) {
    data.title = input.title;
    changedFields.push("title");
  }
  if (input.description && input.description !== current.description) {
    data.description = input.description;
    changedFields.push("description");
  }
  if (input.category && input.category !== current.category) {
    data.category = input.category;
    changedFields.push("category");
  }
  if (changedFields.length > 0) {
    activities.push({
      ticketId: id,
      actorId: actor.id,
      action: "TICKET_UPDATED",
      metadata: { fields: changedFields },
    });
  }

  if (Object.keys(data).length === 0) {
    throw new UnprocessableError("No effective changes");
  }

  const updated = await prisma.$transaction(async (tx) => {
    const ticket = await tx.ticket.update({ where: { id }, data, include: ticketInclude });
    if (activities.length > 0) await tx.activityLog.createMany({ data: activities });
    return ticket;
  });

  if (statusChange || assignmentChanged) {
    await notifyTicketUpdated(id, actor, {
      ...(statusChange ? { status: statusChange } : {}),
      ...(assignmentChanged ? { assignedToId: input.assignedToId ?? null } : {}),
    }).catch((error) => {
      logger.error({ err: error, ticketId: id }, "Could not queue ticket-updated email");
    });
  }

  return serializeTicket(updated);
}

/**
 * Aggregates dashboard counters for staff roles.
 */
export async function ticketStats() {
  const now = new Date();
  const [byStatus, overdue, resolution] = await Promise.all([
    prisma.ticket.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.ticket.count({
      where: { dueAt: { lt: now }, status: { in: ["OPEN", "IN_PROGRESS"] } },
    }),
    prisma.$queryRaw<{ hours: number | null }[]>`
      SELECT AVG(EXTRACT(EPOCH FROM (resolved_at - created_at)) / 3600)::float AS hours
      FROM tickets
      WHERE resolved_at IS NOT NULL
    `,
  ]);

  const counts = { OPEN: 0, IN_PROGRESS: 0, RESOLVED: 0, CLOSED: 0 };
  for (const row of byStatus) counts[row.status] = row._count._all;

  const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
  const avg = resolution[0]?.hours ?? null;

  return {
    total,
    byStatus: counts,
    overdue,
    avgResolutionHours: avg === null ? null : Math.round(avg * 10) / 10,
  };
}

/**
 * Exports the actor-scoped ticket set with CSV formula neutralization.
 */
export async function exportTickets(
  actor: Actor,
  filters: z.infer<typeof exportQuerySchema>,
): Promise<{ csv: string; count: number }> {
  const where = buildWhere(actor, filters);
  const orderBy = { [filters.sort]: filters.order } as Prisma.TicketOrderByWithRelationInput;

  const rows = await prisma.ticket.findMany({
    where,
    include: ticketInclude,
    orderBy,
    take: 5000,
  });

  const headers = [
    "Reference",
    "Title",
    "Status",
    "Priority",
    "Category",
    "Created by",
    "Assigned to",
    "Created at",
    "Due at",
    "Resolved at",
    "Closed at",
  ];

  const data = rows.map((ticket) => [
    formatTicketNumber(ticket.number),
    ticket.title,
    ticket.status,
    ticket.priority,
    ticket.category,
    ticket.createdBy.email,
    ticket.assignedTo?.email ?? "",
    ticket.createdAt.toISOString(),
    ticket.dueAt.toISOString(),
    ticket.resolvedAt?.toISOString() ?? "",
    ticket.closedAt?.toISOString() ?? "",
  ]);

  // BOM keeps Excel happy with UTF-8 accents.
  return { csv: `\uFEFF${toCsv(headers, data)}`, count: rows.length };
}
