import { z } from "zod";
import { registerSchema } from "./auth.js";

export const createUserSchema = registerSchema.extend({
  role: z.enum(["ADMIN", "AGENT", "REQUESTER"]),
});

export const roleQuerySchema = z.object({
  role: z.enum(["ADMIN", "AGENT", "REQUESTER"]).optional(),
});
