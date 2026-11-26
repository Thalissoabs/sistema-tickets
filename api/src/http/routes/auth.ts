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
import { loginSchema, mfaDisableSchema, mfaEnableSchema, mfaRecoveryCodesSchema, mfaVerifySchema, passwordResetConfirmSchema, passwordResetRequestSchema, registerSchema, updateLocaleSchema, emailChangeRequestSchema, emailChangeConfirmSchema } from "../schemas/auth.js";
import * as authService from "../../application/auth-service.js";
import * as mfaService from "../../application/mfa-service.js";
import * as passwordResetService from "../../application/password-reset-service.js";
import * as emailChangeService from "../../application/email-change-service.js";
import { ForbiddenError, UnauthorizedError } from "../errors.js";
import { ERROR_CODES } from "../error-codes.js";

const loginLimiter = rateLimit({
  windowMs: 60_000,
  limit: config.loginRateLimitMax,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: () => config.isTest,
  message: { error: { code: ERROR_CODES.RATE_LIMITED, message: "Too many login attempts. Try again in a minute." } },
});

const mfaLimiter = rateLimit({
  windowMs: 60_000,
  limit: config.mfaRateLimitMax,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: () => config.isTest,
  message: { error: { code: ERROR_CODES.RATE_LIMITED, message: "Too many verification attempts. Try again later." } },
});

const passwordResetLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: config.passwordResetRateLimitMax,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: () => config.isTest,
  message: { error: { code: ERROR_CODES.RATE_LIMITED, message: "Too many password reset requests. Try again later." } },
});

const emailChangeLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: config.emailChangeRateLimitMax,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: () => config.isTest,
  message: { error: { code: ERROR_CODES.RATE_LIMITED, message: "Too many email change requests. Try again later." } },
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
    if ("mfaRequired" in session) {
      res.json(session);
      return;
    }
    setRefreshCookie(res, session.refreshToken, session.refreshExpiresAt);
    res.json({ accessToken: session.accessToken, user: session.user });
  }),
);

authRouter.post(
  "/mfa/verify",
  mfaLimiter,
  asyncHandler(async (req, res) => {
    const input = mfaVerifySchema.parse(req.body);
    const session = await authService.completeMfaLogin(input.challengeToken, input.code, meta(req));
    setRefreshCookie(res, session.refreshToken, session.refreshExpiresAt);
    res.json({ accessToken: session.accessToken, user: session.user });
  }),
);

authRouter.post(
  "/password-reset/request",
  passwordResetLimiter,
  asyncHandler(async (req, res) => {
    const input = passwordResetRequestSchema.parse(req.body);
    await passwordResetService.requestPasswordReset(input.email, input.locale);
    res.status(202).json({ message: passwordResetService.PASSWORD_RESET_GENERIC_MESSAGE });
  }),
);

authRouter.post(
  "/password-reset/confirm",
  passwordResetLimiter,
  asyncHandler(async (req, res) => {
    const input = passwordResetConfirmSchema.parse(req.body);
    await passwordResetService.resetPassword(input.token, input.password);
    res.json({ message: "Password updated. Sign in with your new password." });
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

authRouter.patch(
  "/me/locale",
  requireAuth,
  asyncHandler(async (req, res) => {
    const input = updateLocaleSchema.parse(req.body);
    const user = await authService.updateLocale(req.user!.id, input.locale);
    res.json({ user });
  }),
);

authRouter.post(
  "/email-change/request",
  requireAuth,
  emailChangeLimiter,
  asyncHandler(async (req, res) => {
    const input = emailChangeRequestSchema.parse(req.body);
    await emailChangeService.requestEmailChange(req.user!.id, input.newEmail, input.currentPassword);
    res.status(202).json({
      message: "If the address is available, a verification link has been sent to it.",
    });
  }),
);

authRouter.post(
  "/email-change/confirm",
  emailChangeLimiter,
  asyncHandler(async (req, res) => {
    const input = emailChangeConfirmSchema.parse(req.body);
    const user = await emailChangeService.confirmEmailChange(input.token);
    res.json({ user, message: "Email updated. Sign in with the new address." });
  }),
);

authRouter.get(
  "/mfa",
  requireAuth,
  asyncHandler(async (req, res) => {
    const mfa = await mfaService.getMfaStatus(req.user!.id);
    res.json({ mfa });
  }),
);

authRouter.post(
  "/mfa/setup",
  requireAuth,
  asyncHandler(async (req, res) => {
    const setup = await mfaService.createMfaSetup(req.user!.id);
    res.json(setup);
  }),
);

authRouter.post(
  "/mfa/enable",
  requireAuth,
  asyncHandler(async (req, res) => {
    const input = mfaEnableSchema.parse(req.body);
    const result = await mfaService.enableMfa(req.user!.id, input.secret, input.code);
    res.status(201).json(result);
  }),
);

authRouter.post(
  "/mfa/disable",
  requireAuth,
  asyncHandler(async (req, res) => {
    const input = mfaDisableSchema.parse(req.body);
    await mfaService.disableMfa(req.user!.id, input.password, input.code);
    res.status(204).send();
  }),
);

authRouter.post(
  "/mfa/recovery-codes",
  requireAuth,
  asyncHandler(async (req, res) => {
    const input = mfaRecoveryCodesSchema.parse(req.body);
    const result = await mfaService.regenerateRecoveryCodes(
      req.user!.id,
      input.password,
      input.code,
    );
    res.status(201).json(result);
  }),
);

export { loginSchema, registerSchema } from "../schemas/auth.js";
