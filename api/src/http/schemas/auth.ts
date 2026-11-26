import { z } from "zod";
import { passwordIssues } from "../../domain/password.js";
import { SUPPORTED_LOCALES } from "../../domain/locale.js";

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

const verificationCodeSchema = z
  .string()
  .trim()
  .min(6)
  .max(20)
  .regex(/^[A-Za-z0-9-]+$/, "Enter a verification code");

export const mfaVerifySchema = z.object({
  challengeToken: z.string().trim().min(20).max(200),
  code: verificationCodeSchema,
});

export const mfaEnableSchema = z.object({
  secret: z.string().trim().min(16).max(128),
  code: verificationCodeSchema,
});

export const mfaDisableSchema = z.object({
  password: z.string().min(1).max(128),
  code: verificationCodeSchema,
});

export const mfaRecoveryCodesSchema = z.object({
  password: z.string().min(1).max(128),
  code: verificationCodeSchema,
});

export const passwordResetRequestSchema = z.object({
  email: emailSchema,
  locale: z.enum(SUPPORTED_LOCALES).optional(),
});

export const updateLocaleSchema = z.object({
  locale: z.enum(SUPPORTED_LOCALES),
});

export const emailChangeRequestSchema = z.object({
  newEmail: emailSchema,
  currentPassword: z.string().min(1).max(128),
});

export const emailChangeConfirmSchema = z.object({
  token: z.string().trim().min(20).max(200),
});

export const passwordResetConfirmSchema = z.object({
  token: z.string().trim().min(20).max(200),
  password: passwordSchema,
});
