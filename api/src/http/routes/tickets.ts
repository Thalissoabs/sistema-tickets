import { Router } from "express";
import multer from "multer";
import { asyncHandler } from "../async-handler.js";
import { requireAuth, requireRole } from "../middlewares/auth.js";
import {
  createTicketSchema,
  exportQuerySchema,
  listTicketsQuerySchema,
  updateTicketSchema,
} from "../schemas/ticket.js";
import { commentSchema } from "../schemas/comment.js";
import { attachmentUploadSchema } from "../schemas/attachment.js";
import * as ticketService from "../../application/ticket-service.js";
import * as commentService from "../../application/comment-service.js";
import * as attachmentService from "../../application/attachment-service.js";
import {
  MAX_ATTACHMENT_BYTES,
  MAX_FILES_PER_REQUEST,
} from "../../domain/attachment.js";
import { NotFoundError } from "../errors.js";

export const ticketsRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_ATTACHMENT_BYTES, files: MAX_FILES_PER_REQUEST },
});

ticketsRouter.use(requireAuth);

ticketsRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const input = createTicketSchema.parse(req.body);
    const ticket = await ticketService.createTicket(input, req.user!);
    res.status(201).json({ ticket });
  }),
);

ticketsRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const filters = listTicketsQuerySchema.parse(req.query);
    const result = await ticketService.listTickets(req.user!, filters);
    res.json(result);
  }),
);

ticketsRouter.get(
  "/stats",
  requireRole("ADMIN", "AGENT"),
  asyncHandler(async (_req, res) => {
    res.json({ stats: await ticketService.ticketStats() });
  }),
);

ticketsRouter.get(
  "/export.csv",
  requireRole("ADMIN", "AGENT"),
  asyncHandler(async (req, res) => {
    const filters = exportQuerySchema.parse(req.query);
    const { csv, count } = await ticketService.exportTickets(req.user!, filters);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="tickets-${new Date().toISOString().slice(0, 10)}.csv"`,
    );
    res.setHeader("X-Export-Rows", String(count));
    res.send(csv);
  }),
);

ticketsRouter.get(
  "/:id/comments",
  asyncHandler(async (req, res) => {
    const id = req.params.id;
    if (!id) throw new NotFoundError("Ticket not found");
    res.json({ comments: await commentService.listComments(id, req.user!) });
  }),
);

ticketsRouter.post(
  "/:id/comments",
  asyncHandler(async (req, res) => {
    const id = req.params.id;
    if (!id) throw new NotFoundError("Ticket not found");
    const input = commentSchema.parse(req.body);
    const comment = await commentService.addComment(id, req.user!, input.body);
    res.status(201).json({ comment });
  }),
);

ticketsRouter.get(
  "/:id/activity",
  asyncHandler(async (req, res) => {
    const id = req.params.id;
    if (!id) throw new NotFoundError("Ticket not found");
    res.json({ activities: await commentService.listActivity(id, req.user!) });
  }),
);

ticketsRouter.post(
  "/:id/attachments",
  upload.array("files", MAX_FILES_PER_REQUEST),
  asyncHandler(async (req, res) => {
    const id = req.params.id;
    if (!id) throw new NotFoundError("Ticket not found");

    const input = attachmentUploadSchema.parse({ commentId: req.body?.commentId });
    const files = Array.isArray(req.files) ? req.files : [];
    const attachments = await attachmentService.addAttachments(
      id,
      req.user!,
      files.map((file) => ({ originalName: file.originalname, buffer: file.buffer })),
      input.commentId,
    );
    res.status(201).json({ attachments });
  }),
);

ticketsRouter.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = req.params.id;
    if (!id) throw new NotFoundError("Ticket not found");
    const ticket = await ticketService.getTicket(id, req.user!);
    res.json({ ticket });
  }),
);

ticketsRouter.patch(
  "/:id",
  requireRole("ADMIN", "AGENT"),
  asyncHandler(async (req, res) => {
    const id = req.params.id;
    if (!id) throw new NotFoundError("Ticket not found");
    const input = updateTicketSchema.parse(req.body);
    const ticket = await ticketService.updateTicket(id, input, req.user!);
    res.json({ ticket });
  }),
);
