import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(3001),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("info"),
  CORS_ORIGINS: z
    .string()
    .default("http://localhost:5173")
    .transform((value) =>
      value
        .split(",")
        .map((origin) => origin.trim())
        .filter(Boolean),
    ),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  COOKIE_SECURE: z.enum(["true", "false"]).optional(),
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(5),
  MFA_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
  PASSWORD_RESET_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(5),
  EMAIL_CHANGE_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(5),
  ENABLE_API_DOCS: z.enum(["true", "false"]).optional(),
  ALLOW_PUBLIC_REGISTRATION: z.enum(["true", "false"]).optional(),
  UPLOAD_DIR: z.string().default("uploads"),
  APP_BASE_URL: z.string().url().default("http://localhost:5173"),
  SETTINGS_ENCRYPTION_KEY: z.string().min(16).optional(),
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
  JWT_EXPIRES_IN: z.string().default("15m"),
  REFRESH_TOKEN_DAYS: z.coerce.number().int().positive().default(7),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
  throw new Error(`Invalid environment configuration:\n${details.join("\n")}`);
}

export const config = {
  env: parsed.data.NODE_ENV,
  isTest: parsed.data.NODE_ENV === "test",
  isProduction: parsed.data.NODE_ENV === "production",
  port: parsed.data.PORT,
  logLevel: parsed.data.LOG_LEVEL,
  corsOrigins: parsed.data.CORS_ORIGINS,
  trustProxy: parsed.data.TRUST_PROXY,
  cookieSecure:
    parsed.data.COOKIE_SECURE === undefined
      ? parsed.data.NODE_ENV === "production"
      : parsed.data.COOKIE_SECURE === "true",
  loginRateLimitMax: parsed.data.LOGIN_RATE_LIMIT_MAX,
  mfaRateLimitMax: parsed.data.MFA_RATE_LIMIT_MAX,
  passwordResetRateLimitMax: parsed.data.PASSWORD_RESET_RATE_LIMIT_MAX,
  emailChangeRateLimitMax: parsed.data.EMAIL_CHANGE_RATE_LIMIT_MAX,
  apiDocsEnabled:
    parsed.data.ENABLE_API_DOCS === undefined
      ? parsed.data.NODE_ENV !== "production"
      : parsed.data.ENABLE_API_DOCS === "true",
  allowPublicRegistration:
    parsed.data.ALLOW_PUBLIC_REGISTRATION === undefined
      ? parsed.data.NODE_ENV !== "production"
      : parsed.data.ALLOW_PUBLIC_REGISTRATION === "true",
  uploadDir: parsed.data.UPLOAD_DIR,
  appBaseUrl: parsed.data.APP_BASE_URL.replace(/\/+$/, ""),
  settingsEncryptionKey: parsed.data.SETTINGS_ENCRYPTION_KEY,
  databaseUrl: parsed.data.DATABASE_URL,
  jwt: {
    secret: parsed.data.JWT_SECRET,
    expiresIn: parsed.data.JWT_EXPIRES_IN,
  },
  refreshTokenDays: parsed.data.REFRESH_TOKEN_DAYS,
};
