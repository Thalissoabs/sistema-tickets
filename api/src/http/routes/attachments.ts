import { Router } from "express";
import { asyncHandler } from "../async-handler.js";
import { requireAuth } from "../middlewares/auth.js";
import { NotFoundError } from "../errors.js";
import { contentDisposition } from "../../domain/attachment.js";
import * as attachmentService from "../../application/attachment-service.js";

export const attachmentsRouter = Router();

attachmentsRouter.get(
  "/:id/download",
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = req.params.id;
    if (!id) throw new NotFoundError("Attachment not found");

    const { buffer, attachment } = await attachmentService.getAttachmentForDownload(
      id,
      req.user!,
    );

    const mime = attachment.mimeType.startsWith("text/")
      ? `${attachment.mimeType}; charset=utf-8`
      : attachment.mimeType;

    res.setHeader("Content-Type", mime);
    res.setHeader("Content-Length", String(buffer.length));
    res.setHeader("Content-Disposition", contentDisposition(attachment.originalName));
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "sandbox");
    res.send(buffer);
  }),
);
