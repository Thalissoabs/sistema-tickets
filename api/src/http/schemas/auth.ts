import { z } from "zod";
import { passwordIssues } from "../../domain/password.js";

const passwordSchema = z.string().superRefine((value, ctx) => {
  const issues = passwordIssues(value);
  if (issues.length > 0) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Password needs ${issues.join(", ")}` });
  }
});

export { passwordSchema };

const emailSchema = z.string().trim().toLowerCase().email().max(254);

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: emailSchema,
  password: passwordSchema,
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
});
