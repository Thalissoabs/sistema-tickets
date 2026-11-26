import { Router } from "express";
import { asyncHandler } from "../async-handler.js";
import { requireAuth, requireRole } from "../middlewares/auth.js";
import { emailSettingsSchema } from "../schemas/email.js";
import * as emailService from "../../application/email-service.js";

export const emailRouter = Router();

emailRouter.use(requireAuth, requireRole("ADMIN"));

emailRouter.get(
  "/",
  asyncHandler(async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ email: await emailService.getEmailSettings() });
  }),
);

emailRouter.put(
  "/",
  asyncHandler(async (req, res) => {
    const input = emailSettingsSchema.parse(req.body);
    const email = await emailService.saveEmailSettings(input);
    res.json({ email });
  }),
);

emailRouter.post(
  "/test",
  asyncHandler(async (req, res) => {
    const to = req.user!.email;
    const result = await emailService.sendTestEmail(to, req.user!.locale);
    res.json({ message: "Test email sent", ...result });
  }),
);
