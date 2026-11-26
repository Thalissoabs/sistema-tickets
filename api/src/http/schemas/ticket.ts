import { z } from "zod";

const priority = z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]);
const category = z.enum(["HARDWARE", "SOFTWARE", "NETWORK", "ACCESS", "OTHER"]);
const status = z.enum(["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"]);

export const createTicketSchema = z.object({
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().min(10).max(5000),
  priority: priority.default("MEDIUM"),
  category: category.default("OTHER"),
  assignedToId: z.string().cuid().nullish(),
});

export const updateTicketSchema = z
  .object({
    title: z.string().trim().min(3).max(120).optional(),
    description: z.string().trim().min(10).max(5000).optional(),
    priority: priority.optional(),
    category: category.optional(),
    status: status.optional(),
    assignedToId: z.string().cuid().nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "At least one field is required" });

export const listTicketsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  status: status.optional(),
  priority: priority.optional(),
  category: category.optional(),
  assignedToId: z.union([z.string().cuid(), z.literal("me")]).optional(),
  q: z.string().trim().max(100).optional(),
  sort: z.enum(["createdAt", "updatedAt", "dueAt", "number"]).default("dueAt"),
  order: z.enum(["asc", "desc"]).default("asc"),
});

export const exportQuerySchema = listTicketsQuerySchema.omit({ page: true, pageSize: true });
