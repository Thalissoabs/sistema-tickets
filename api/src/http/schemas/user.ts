import { z } from "zod";
import { passwordSchema, registerSchema } from "./auth.js";

export const createUserSchema = registerSchema.extend({
  role: z.enum(["ADMIN", "AGENT", "REQUESTER"]),
});

export const roleQuerySchema = z.object({
  role: z.enum(["ADMIN", "AGENT", "REQUESTER"]).optional(),
});

export const listUsersQuerySchema = z.object({
  role: z.enum(["ADMIN", "AGENT", "REQUESTER"]).optional(),
  includeInactive: z.enum(["true", "false"]).optional(),
});

export const updateUserSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    role: z.enum(["ADMIN", "AGENT", "REQUESTER"]).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: "At least one field is required" });

export const resetPasswordSchema = z.object({
  password: passwordSchema,
});
