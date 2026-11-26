import { OpenApiGeneratorV3, OpenAPIRegistry, extendZodWithOpenApi } from "@asteasolutions/zod-to-openapi";
import { z } from "zod";

extendZodWithOpenApi(z);
import { loginSchema, registerSchema } from "../http/schemas/auth.js";
import { createUserSchema, listUsersQuerySchema, resetPasswordSchema, updateUserSchema } from "../http/schemas/user.js";
import { brandingUpdateSchema } from "../http/schemas/branding.js";
import {
  createTicketSchema,
  exportQuerySchema,
  listTicketsQuerySchema,
  updateTicketSchema,
} from "../http/schemas/ticket.js";
import { commentSchema } from "../http/schemas/comment.js";

const registry = new OpenAPIRegistry();

registry.registerComponent("securitySchemes", "bearerAuth", {
  type: "http",
  scheme: "bearer",
  bearerFormat: "JWT",
});
registry.registerComponent("securitySchemes", "cookieAuth", {
  type: "apiKey",
  in: "cookie",
  name: "st_refresh",
});

const Role = z.enum(["ADMIN", "AGENT", "REQUESTER"]);
const Status = z.enum(["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"]);
const Priority = z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]);
const Category = z.enum(["HARDWARE", "SOFTWARE", "NETWORK", "ACCESS", "OTHER"]);
const Action = z.enum([
  "TICKET_CREATED",
  "STATUS_CHANGED",
  "PRIORITY_CHANGED",
  "ASSIGNED",
  "COMMENT_ADDED",
  "TICKET_UPDATED",
]);

const User = registry.register(
  "User",
  z.object({
    id: z.string(),
    email: z.string().email(),
    name: z.string(),
    role: Role,
    isActive: z.boolean().optional(),
    createdAt: z.string().datetime().optional(),
  }),
);

const Ticket = registry.register(
  "Ticket",
  z.object({
    id: z.string(),
    number: z.number().int(),
    reference: z.string(),
    title: z.string(),
    description: z.string(),
    status: Status,
    priority: Priority,
    category: Category,
    dueAt: z.string().datetime(),
    resolvedAt: z.string().datetime().nullable(),
    closedAt: z.string().datetime().nullable(),
    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime(),
    createdBy: User,
    assignedTo: User.nullable(),
  }),
);

const Comment = registry.register(
  "Comment",
  z.object({
    id: z.string(),
    ticketId: z.string(),
    body: z.string(),
    createdAt: z.string().datetime(),
    author: User,
  }),
);

const Activity = registry.register(
  "Activity",
  z.object({
    id: z.string(),
    ticketId: z.string(),
    action: Action,
    fromValue: z.string().nullable(),
    toValue: z.string().nullable(),
    metadata: z.any().nullable(),
    createdAt: z.string().datetime(),
    actor: User,
  }),
);

const Error = registry.register(
  "Error",
  z.object({
    error: z.object({ code: z.string(), message: z.string(), details: z.any().optional() }),
    requestId: z.string().optional(),
  }),
);

const json = (schema: z.ZodTypeAny) => ({ "application/json": { schema } });
const errorResponse = (description: string) => ({ description, content: json(Error) });
const idParams = z.object({ id: z.string() });

registry.registerPath({
  method: "post",
  path: "/api/v1/auth/register",
  tags: ["Auth"],
  summary: "Register as a requester",
  request: { body: { content: json(registerSchema) } },
  responses: {
    201: { description: "User created", content: json(z.object({ user: User })) },
    409: errorResponse("Email already registered"),
    422: errorResponse("Validation error"),
  },
});

registry.registerPath({
  method: "post",
  path: "/api/v1/auth/login",
  tags: ["Auth"],
  summary: "Log in and receive an access token plus a refresh cookie",
  request: { body: { content: json(loginSchema) } },
  responses: {
    200: {
      description: "Authenticated",
      content: json(z.object({ accessToken: z.string(), user: User })),
    },
    401: errorResponse("Invalid credentials"),
  },
});

registry.registerPath({
  method: "post",
  path: "/api/v1/auth/refresh",
  tags: ["Auth"],
  summary: "Rotate the refresh token",
  security: [{ cookieAuth: [] }],
  responses: {
    200: {
      description: "Rotated",
      content: json(z.object({ accessToken: z.string(), user: User })),
    },
    401: errorResponse("Invalid, expired or reused refresh token"),
  },
});

registry.registerPath({
  method: "post",
  path: "/api/v1/auth/logout",
  tags: ["Auth"],
  summary: "Revoke the refresh token",
  security: [{ cookieAuth: [] }],
  responses: { 204: { description: "Logged out" } },
});

registry.registerPath({
  method: "get",
  path: "/api/v1/auth/me",
  tags: ["Auth"],
  summary: "Current user",
  security: [{ bearerAuth: [] }],
  responses: {
    200: { description: "Current user", content: json(z.object({ user: User })) },
    401: errorResponse("Missing or invalid token"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/v1/users",
  tags: ["Users"],
  summary: "List active users, or all users for admins",
  security: [{ bearerAuth: [] }],
  request: { query: listUsersQuerySchema },
  responses: {
    200: { description: "Users", content: json(z.object({ users: z.array(User) })) },
    403: errorResponse("Requires ADMIN or AGENT"),
  },
});

registry.registerPath({
  method: "post",
  path: "/api/v1/users",
  tags: ["Users"],
  summary: "Create a user with any role",
  security: [{ bearerAuth: [] }],
  request: { body: { content: json(createUserSchema) } },
  responses: {
    201: { description: "User created", content: json(z.object({ user: User })) },
    403: errorResponse("Requires ADMIN"),
    409: errorResponse("Email already registered"),
  },
});

registry.registerPath({
  method: "patch",
  path: "/api/v1/users/{id}",
  tags: ["Users"],
  summary: "Update a user's name, role or active state",
  security: [{ bearerAuth: [] }],
  request: { params: idParams, body: { content: json(updateUserSchema) } },
  responses: {
    200: { description: "Updated user", content: json(z.object({ user: User })) },
    403: errorResponse("Requires ADMIN"),
    404: errorResponse("User not found"),
    409: errorResponse("Cannot remove the last active admin or your own access"),
  },
});

registry.registerPath({
  method: "post",
  path: "/api/v1/users/{id}/password",
  tags: ["Users"],
  summary: "Reset a user's password and revoke their sessions",
  security: [{ bearerAuth: [] }],
  request: { params: idParams, body: { content: json(resetPasswordSchema) } },
  responses: {
    204: { description: "Password reset" },
    403: errorResponse("Requires ADMIN"),
    404: errorResponse("User not found"),
    422: errorResponse("Validation error"),
  },
});

const Branding = registry.register(
  "Branding",
  z.object({
    companyName: z.string(),
    logoUrl: z.string().nullable(),
    logoMime: z.string().nullable(),
  }),
);

registry.registerPath({
  method: "get",
  path: "/api/v1/branding",
  tags: ["Branding"],
  summary: "Public company name and logo metadata",
  responses: {
    200: { description: "Branding", content: json(z.object({ branding: Branding })) },
  },
});

registry.registerPath({
  method: "get",
  path: "/api/v1/branding/logo",
  tags: ["Branding"],
  summary: "Public company logo",
  responses: {
    200: {
      description: "Logo image",
      content: {
        "image/png": { schema: z.string() },
        "image/jpeg": { schema: z.string() },
        "image/webp": { schema: z.string() },
      },
    },
    404: errorResponse("No logo uploaded"),
  },
});

registry.registerPath({
  method: "put",
  path: "/api/v1/branding",
  tags: ["Branding"],
  summary: "Update the company name and upload a logo",
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      content: {
        "multipart/form-data": {
          schema: z.object({
            companyName: brandingUpdateSchema.shape.companyName,
            logo: z.any().openapi({ type: "string", format: "binary" }),
          }),
        },
      },
    },
  },
  responses: {
    200: { description: "Updated branding", content: json(z.object({ branding: Branding })) },
    403: errorResponse("Requires ADMIN"),
    413: errorResponse("Logo larger than 2 MB"),
    422: errorResponse("Invalid logo or company name"),
  },
});

registry.registerPath({
  method: "delete",
  path: "/api/v1/branding/logo",
  tags: ["Branding"],
  summary: "Remove the company logo",
  security: [{ bearerAuth: [] }],
  responses: {
    200: { description: "Logo removed", content: json(z.object({ branding: Branding })) },
    403: errorResponse("Requires ADMIN"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/v1/tickets",
  tags: ["Tickets"],
  summary: "List tickets with pagination and filters",
  security: [{ bearerAuth: [] }],
  request: { query: listTicketsQuerySchema },
  responses: {
    200: {
      description: "Paginated tickets",
      content: json(
        z.object({
          data: z.array(Ticket),
          meta: z.object({
            page: z.number().int(),
            pageSize: z.number().int(),
            total: z.number().int(),
            totalPages: z.number().int(),
          }),
        }),
      ),
    },
    401: errorResponse("Missing or invalid token"),
  },
});

registry.registerPath({
  method: "post",
  path: "/api/v1/tickets",
  tags: ["Tickets"],
  summary: "Create a ticket",
  security: [{ bearerAuth: [] }],
  request: { body: { content: json(createTicketSchema) } },
  responses: {
    201: { description: "Ticket created", content: json(z.object({ ticket: Ticket })) },
    422: errorResponse("Validation error"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/v1/tickets/stats",
  tags: ["Tickets"],
  summary: "Ticket counters and average resolution time",
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: "Stats",
      content: json(
        z.object({
          stats: z.object({
            total: z.number().int(),
            byStatus: z.record(z.string(), z.number().int()),
            overdue: z.number().int(),
            avgResolutionHours: z.number().nullable(),
          }),
        }),
      ),
    },
    403: errorResponse("Requires ADMIN or AGENT"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/v1/tickets/export.csv",
  tags: ["Tickets"],
  summary: "Export tickets as CSV using the same filters as the list",
  security: [{ bearerAuth: [] }],
  request: { query: exportQuerySchema },
  responses: {
    200: { description: "CSV file", content: { "text/csv": { schema: z.string() } } },
    403: errorResponse("Requires ADMIN or AGENT"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/v1/tickets/{id}",
  tags: ["Tickets"],
  summary: "Ticket detail",
  security: [{ bearerAuth: [] }],
  request: { params: idParams },
  responses: {
    200: { description: "Ticket", content: json(z.object({ ticket: Ticket })) },
    404: errorResponse("Not found or not visible to the requester"),
  },
});

registry.registerPath({
  method: "patch",
  path: "/api/v1/tickets/{id}",
  tags: ["Tickets"],
  summary: "Update status, priority, assignee or content",
  security: [{ bearerAuth: [] }],
  request: { params: idParams, body: { content: json(updateTicketSchema) } },
  responses: {
    200: { description: "Updated ticket", content: json(z.object({ ticket: Ticket })) },
    403: errorResponse("Requires ADMIN or AGENT"),
    404: errorResponse("Ticket not found"),
    409: errorResponse("Invalid transition or closed ticket"),
    422: errorResponse("Validation error"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/v1/tickets/{id}/comments",
  tags: ["Comments"],
  summary: "List comments in chronological order",
  security: [{ bearerAuth: [] }],
  request: { params: idParams },
  responses: {
    200: { description: "Comments", content: json(z.object({ comments: z.array(Comment) })) },
    404: errorResponse("Ticket not found"),
  },
});

registry.registerPath({
  method: "post",
  path: "/api/v1/tickets/{id}/comments",
  tags: ["Comments"],
  summary: "Add a comment",
  security: [{ bearerAuth: [] }],
  request: { params: idParams, body: { content: json(commentSchema) } },
  responses: {
    201: { description: "Comment created", content: json(z.object({ comment: Comment })) },
    404: errorResponse("Ticket not found"),
    409: errorResponse("Closed tickets cannot receive comments"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/v1/tickets/{id}/activity",
  tags: ["Activity"],
  summary: "Audit timeline for a ticket",
  security: [{ bearerAuth: [] }],
  request: { params: idParams },
  responses: {
    200: {
      description: "Activities",
      content: json(z.object({ activities: z.array(Activity) })),
    },
    404: errorResponse("Ticket not found"),
  },
});

export const openApiDocument = new OpenApiGeneratorV3(registry.definitions).generateDocument({
  openapi: "3.0.3",
  info: {
    title: "SistemaTickets API",
    version: "1.0.0",
    description:
      "Helpdesk API: authentication, tickets, SLA, assignment, comments and audit trail.",
  },
  servers: [{ url: "/", description: "Current host" }],
  tags: [
    { name: "Auth", description: "Registration, login and token rotation" },
    { name: "Users", description: "User administration" },
    { name: "Branding", description: "Company name and logo" },
    { name: "Tickets", description: "Ticket lifecycle" },
    { name: "Comments", description: "Conversation on a ticket" },
    { name: "Activity", description: "Audit timeline" },
  ],
});
