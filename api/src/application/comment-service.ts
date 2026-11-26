import { prisma } from "../infra/db.js";
import { findTicketForActor, type Actor } from "./ticket-service.js";
import { ConflictError } from "../http/errors.js";
import { attachmentSelect, serializeAttachment } from "./attachment-view.js";
import { notifyCommentAdded } from "./email-service.js";
import { logger } from "../infra/logger.js";

const authorSelect = { id: true, name: true, email: true, role: true } as const;

/**
 * Lists comments only after the ticket ACL has authorized the actor.
 */
export async function listComments(ticketId: string, actor: Actor) {
  await findTicketForActor(ticketId, actor);
  const comments = await prisma.comment.findMany({
    where: { ticketId },
    include: {
      author: { select: authorSelect },
      attachments: {
        orderBy: { createdAt: "asc" },
        select: attachmentSelect,
      },
    },
    orderBy: { createdAt: "asc" },
  });

  return comments.map((comment) => ({
    ...comment,
    attachments: comment.attachments.map(serializeAttachment),
  }));
}

/**
 * Adds a comment and activity row in one transaction, then queues notification outside it.
 */
export async function addComment(ticketId: string, actor: Actor, body: string) {
  const ticket = await findTicketForActor(ticketId, actor);
  if (ticket.status === "CLOSED") {
    throw new ConflictError("Closed tickets cannot receive comments");
  }

  const comment = await prisma.$transaction(async (tx) => {
    const created = await tx.comment.create({
      data: { ticketId, authorId: actor.id, body },
      include: { author: { select: authorSelect } },
    });

    await tx.activityLog.create({
      data: {
        ticketId,
        actorId: actor.id,
        action: "COMMENT_ADDED",
        metadata: { commentId: created.id },
      },
    });

    return created;
  });

  await notifyCommentAdded(ticketId, comment.id, actor).catch((error) => {
    logger.error({ err: error, ticketId, commentId: comment.id }, "Could not queue comment email");
  });

  return comment;
}

/**
 * Returns the ticket timeline after the same ACL check as the ticket itself.
 */
export async function listActivity(ticketId: string, actor: Actor) {
  await findTicketForActor(ticketId, actor);
  return prisma.activityLog.findMany({
    where: { ticketId },
    include: { actor: { select: authorSelect } },
    orderBy: { createdAt: "asc" },
  });
}
