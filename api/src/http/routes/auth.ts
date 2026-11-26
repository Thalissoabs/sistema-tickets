import { Router } from "express";
import rateLimit from "express-rate-limit";
import { config } from "../../infra/config.js";
import { asyncHandler } from "../async-handler.js";
import { requireAuth } from "../middlewares/auth.js";
import {
  REFRESH_COOKIE,
  clearRefreshCookie,
  setRefreshCookie,
} from "../auth-cookies.js";
import { loginSchema, registerSchema } from "../schemas/auth.js";
import * as authService from "../../application/auth-service.js";
import { ForbiddenError, UnauthorizedError } from "../errors.js";

const loginLimiter = rateLimit({
  windowMs: 60_000,
  limit: config.loginRateLimitMax,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: () => config.isTest,
  message: { error: { code: "RATE_LIMITED", message: "Too many login attempts. Try again in a minute." } },
});

function meta(req: { ip?: string; header: (name: string) => string | undefined }) {
  return { ip: req.ip, userAgent: req.header("user-agent") };
}

export const authRouter = Router();

authRouter.use((_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

authRouter.post(
  "/register",
  asyncHandler(async (req, res) => {
    if (!config.allowPublicRegistration) {
      throw new ForbiddenError("Public registration is disabled");
    }
    const input = registerSchema.parse(req.body);
    const user = await authService.register(input);
    res.status(201).json({ user });
  }),
);

authRouter.post(
  "/login",
  loginLimiter,
  asyncHandler(async (req, res) => {
    const input = loginSchema.parse(req.body);
    const session = await authService.login(input, meta(req));
    setRefreshCookie(res, session.refreshToken, session.refreshExpiresAt);
    res.json({ accessToken: session.accessToken, user: session.user });
  }),
);

authRouter.post(
  "/refresh",
  asyncHandler(async (req, res) => {
    const token = req.cookies?.[REFRESH_COOKIE] as string | undefined;
    if (!token) throw new UnauthorizedError("Refresh token missing");
    const session = await authService.refresh(token, meta(req));
    setRefreshCookie(res, session.refreshToken, session.refreshExpiresAt);
    res.json({ accessToken: session.accessToken, user: session.user });
  }),
);

authRouter.post(
  "/logout",
  asyncHandler(async (req, res) => {
    await authService.logout(req.cookies?.[REFRESH_COOKIE] as string | undefined);
    clearRefreshCookie(res);
    res.status(204).send();
  }),
);

authRouter.get(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await authService.getMe(req.user!.id);
    res.json({ user });
  }),
);

export { loginSchema, registerSchema } from "../schemas/auth.js";
