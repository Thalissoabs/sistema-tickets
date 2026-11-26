import { Router } from "express";
import { asyncHandler } from "../async-handler.js";
import { requireAuth, requireRole } from "../middlewares/auth.js";
import {
  createTicketSchema,
  listTicketsQuerySchema,
  updateTicketSchema,
} from "../schemas/ticket.js";
import * as ticketService from "../../application/ticket-service.js";
import { NotFoundError } from "../errors.js";

export const ticketsRouter = Router();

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
