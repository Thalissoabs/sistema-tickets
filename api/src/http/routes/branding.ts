import { Router } from "express";
import multer from "multer";
import { asyncHandler } from "../async-handler.js";
import { requireAuth, requireRole } from "../middlewares/auth.js";
import { NotFoundError, UnprocessableError } from "../errors.js";
import { brandingUpdateSchema } from "../schemas/branding.js";
import * as brandingService from "../../application/branding-service.js";

const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const ALLOWED_MIME = new Set(["image/png", "image/jpeg", "image/webp"]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_LOGO_BYTES, files: 1 },
  fileFilter(_req, file, callback) {
    if (!ALLOWED_MIME.has(file.mimetype)) {
      callback(new UnprocessableError("Logo must be a PNG, JPEG or WebP image"));
      return;
    }
    callback(null, true);
  },
});

export const brandingRouter = Router();

brandingRouter.get(
  "/",
  asyncHandler(async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ branding: await brandingService.getBranding() });
  }),
);

brandingRouter.get(
  "/logo",
  asyncHandler(async (_req, res) => {
    const logo = await brandingService.readLogo();
    if (!logo) throw new NotFoundError("Logo not found");

    res.setHeader("Content-Type", logo.mime);
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.send(logo.buffer);
  }),
);

brandingRouter.put(
  "/",
  requireAuth,
  requireRole("ADMIN"),
  upload.single("logo"),
  asyncHandler(async (req, res) => {
    const input = brandingUpdateSchema.parse({ companyName: req.body?.companyName });
    if (input.companyName === undefined && !req.file) {
      throw new UnprocessableError("Provide a company name or a logo");
    }

    const branding = await brandingService.updateBranding({
      companyName: input.companyName,
      logo: req.file?.buffer,
    });
    res.json({ branding });
  }),
);

brandingRouter.delete(
  "/logo",
  requireAuth,
  requireRole("ADMIN"),
  asyncHandler(async (_req, res) => {
    res.json({ branding: await brandingService.removeLogo() });
  }),
);
