import { prisma } from "../infra/db.js";
import { findTicketForActor, type Actor } from "./ticket-service.js";
import { ConflictError } from "../http/errors.js";

const authorSelect = { id: true, name: true, email: true, role: true } as const;

export async function listComments(ticketId: string, actor: Actor) {
  await findTicketForActor(ticketId, actor);
  return prisma.comment.findMany({
    where: { ticketId },
    include: { author: { select: authorSelect } },
    orderBy: { createdAt: "asc" },
  });
}

export async function addComment(ticketId: string, actor: Actor, body: string) {
  const ticket = await findTicketForActor(ticketId, actor);
  if (ticket.status === "CLOSED") {
    throw new ConflictError("Closed tickets cannot receive comments");
  }

  return prisma.$transaction(async (tx) => {
    const comment = await tx.comment.create({
      data: { ticketId, authorId: actor.id, body },
      include: { author: { select: authorSelect } },
    });

    await tx.activityLog.create({
      data: {
        ticketId,
        actorId: actor.id,
        action: "COMMENT_ADDED",
        metadata: { commentId: comment.id },
      },
    });

    return comment;
  });
}

export async function listActivity(ticketId: string, actor: Actor) {
  await findTicketForActor(ticketId, actor);
  return prisma.activityLog.findMany({
    where: { ticketId },
    include: { actor: { select: authorSelect } },
    orderBy: { createdAt: "asc" },
  });
}
