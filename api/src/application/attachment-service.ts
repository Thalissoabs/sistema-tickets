import { randomBytes } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { prisma } from "../infra/db.js";
import { config } from "../infra/config.js";
import {
  MAX_ATTACHMENTS_PER_TICKET,
  MAX_ATTACHMENT_BYTES,
  detectAttachment,
  sanitizeOriginalName,
} from "../domain/attachment.js";
import { ConflictError, ForbiddenError, NotFoundError, UnprocessableError } from "../http/errors.js";
import { findTicketForActor, type Actor } from "./ticket-service.js";
import {
  attachmentSelect,
  serializeAttachment,
  type AttachmentRow,
} from "./attachment-view.js";

export interface UploadFile {
  originalName: string;
  buffer: Buffer;
}

/**
 * Validates bytes, enforces limits and writes files before the database rows; failures remove orphans.
 */
export async function addAttachments(
  ticketId: string,
  actor: Actor,
  files: UploadFile[],
  commentId?: string,
): Promise<ReturnType<typeof serializeAttachment>[]> {
  if (files.length === 0) throw new UnprocessableError("Choose at least one file");

  const ticket = await findTicketForActor(ticketId, actor);
  if (ticket.status === "CLOSED") {
    throw new ConflictError("Closed tickets cannot receive attachments");
  }

  if (commentId) {
    const comment = await prisma.comment.findFirst({
      where: { id: commentId, ticketId },
      select: { id: true, authorId: true },
    });
    if (!comment) throw new NotFoundError("Comment not found");
    if (actor.role === "REQUESTER" && comment.authorId !== actor.id) {
      throw new ForbiddenError("You can only attach files to your own comments");
    }
  }

  const existing = await prisma.attachment.count({ where: { ticketId } });
  if (existing + files.length > MAX_ATTACHMENTS_PER_TICKET) {
    throw new UnprocessableError(
      `A ticket can have at most ${MAX_ATTACHMENTS_PER_TICKET} attachments`,
    );
  }

  // The extension is only a hint: detectAttachment checks magic bytes. Storage
  // names are generated, never derived from user input, so the path cannot
  // escape the uploads directory.
  const prepared = files.map((file) => {
    if (file.buffer.length > MAX_ATTACHMENT_BYTES) {
      throw new UnprocessableError("Each attachment must be 10 MB or smaller");
    }
    const originalName = sanitizeOriginalName(file.originalName);
    const mimeType = detectAttachment(originalName, file.buffer);
    if (!mimeType) {
      throw new UnprocessableError(
        `Unsupported attachment type: ${originalName}. Use PDF, PNG, JPEG, WebP, DOCX, XLSX, PPTX, TXT or CSV`,
      );
    }
    const extension = path.extname(originalName).toLowerCase();
    return {
      originalName,
      mimeType,
      extension,
      size: file.buffer.length,
      storageName: `${Date.now()}-${randomBytes(8).toString("hex")}${extension}`,
      buffer: file.buffer,
    };
  });

  const directory = path.join(config.uploadDir, "attachments");
  await mkdir(directory, { recursive: true });

  const written: string[] = [];
  try {
    for (const file of prepared) {
      await writeFile(path.join(directory, file.storageName), file.buffer, { flag: "wx" });
      written.push(file.storageName);
    }

    const rows = await prisma.$transaction(async (tx) => {
      const created: AttachmentRow[] = [];
      for (const file of prepared) {
        created.push(
          await tx.attachment.create({
            data: {
              ticketId,
              commentId: commentId ?? null,
              uploaderId: actor.id,
              originalName: file.originalName,
              storageName: file.storageName,
              mimeType: file.mimeType,
              size: file.size,
            },
            select: attachmentSelect,
          }),
        );
      }

      await tx.activityLog.create({
        data: {
          ticketId,
          actorId: actor.id,
          action: "ATTACHMENT_ADDED",
          metadata: {
            attachmentIds: created.map((attachment) => attachment.id),
            names: created.map((attachment) => attachment.originalName),
            ...(commentId ? { commentId } : {}),
          },
        },
      });

      return created;
    });

    return rows.map(serializeAttachment);
  } catch (error) {
    await Promise.all(
      written.map((name) =>
        unlink(path.join(directory, path.basename(name))).catch(() => undefined),
      ),
    );
    throw error;
  }
}

/**
 * Resolves the attachment through the ticket ACL before reading from disk.
 */
export async function getAttachmentForDownload(id: string, actor: Actor) {
  const attachment = await prisma.attachment.findUnique({
    where: { id },
    select: {
      ...attachmentSelect,
      ticketId: true,
      storageName: true,
    },
  });
  if (!attachment) throw new NotFoundError("Attachment not found");

  await findTicketForActor(attachment.ticketId, actor);

  try {
    const buffer = await readFile(
      path.join(config.uploadDir, "attachments", path.basename(attachment.storageName)),
    );
    return { buffer, attachment: serializeAttachment(attachment) };
  } catch {
    throw new NotFoundError("Attachment file not found");
  }
}
