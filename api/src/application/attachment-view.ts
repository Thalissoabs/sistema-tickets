import type { Prisma } from "@prisma/client";

export const attachmentSelect = {
  id: true,
  commentId: true,
  originalName: true,
  mimeType: true,
  size: true,
  createdAt: true,
  uploader: { select: { id: true, name: true } },
} satisfies Prisma.AttachmentSelect;

export type AttachmentRow = Prisma.AttachmentGetPayload<{ select: typeof attachmentSelect }>;

export function serializeAttachment(attachment: AttachmentRow) {
  return {
    ...attachment,
    downloadUrl: `/attachments/${attachment.id}/download`,
  };
}
