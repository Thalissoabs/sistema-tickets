import { z } from "zod";

export const emailSettingsSchema = z
  .object({
    enabled: z.boolean().default(false),
    host: z.string().trim().max(255).default(""),
    port: z.coerce.number().int().min(1).max(65535).default(587),
    secure: z.enum(["starttls", "ssl", "none"]).default("starttls"),
    username: z.string().trim().max(255).default(""),
    password: z.string().max(500).optional(),
    clearPassword: z.boolean().default(false),
    fromName: z.string().trim().max(120).default(""),
    fromEmail: z.string().trim().toLowerCase().email().or(z.literal("")).default(""),
    replyTo: z.string().trim().toLowerCase().email().or(z.literal("")).optional(),
  })
  .superRefine((value, ctx) => {
    if (!value.enabled) return;
    if (!value.host) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["host"], message: "SMTP host is required" });
    }
    if (!value.fromName) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["fromName"],
        message: "Sender name is required",
      });
    }
    if (!value.fromEmail) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["fromEmail"],
        message: "Sender email is required",
      });
    }
  });

export type EmailSettingsInput = z.infer<typeof emailSettingsSchema>;
