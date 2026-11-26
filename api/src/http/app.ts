import express from "express";
import helmet from "helmet";
import cors from "cors";
import compression from "compression";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import { pinoHttp } from "pino-http";
import { config } from "../infra/config.js";
import { logger } from "../infra/logger.js";
import { prisma } from "../infra/db.js";
import { requestId } from "./middlewares/request-id.js";
import { authRouter } from "./routes/auth.js";
import { usersRouter } from "./routes/users.js";
import { brandingRouter } from "./routes/branding.js";
import { emailRouter } from "./routes/email.js";
import { attachmentsRouter } from "./routes/attachments.js";
import { ticketsRouter } from "./routes/tickets.js";
import { docsRouter } from "./routes/docs.js";
import { errorHandler } from "./middlewares/error-handler.js";
import { notFound } from "./middlewares/not-found.js";

export function createApp() {
  const app = express();

  app.disable("x-powered-by");
  if (config.trustProxy > 0) app.set("trust proxy", config.trustProxy);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          "script-src": ["'self'", "https://unpkg.com"],
          "style-src": ["'self'", "https://unpkg.com", "'unsafe-inline'"],
          "img-src": ["'self'", "data:", "https://validator.swagger.io"],
          "font-src": ["'self'", "data:"],
        },
      },
    }),
  );
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || config.corsOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        // Do not turn a disallowed browser origin into a 500. Returning no
        // Access-Control-Allow-Origin makes the browser block the response.
        callback(null, false);
      },
      credentials: true,
    }),
  );
  app.use(compression());
  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());
  app.use(requestId);

  if (!config.isTest) {
    app.use(
      pinoHttp({
        logger,
        genReqId: (_req, res) => res.locals.requestId as string,
        autoLogging: { ignore: (req) => req.url === "/health" },
      }),
    );
    app.use(
      rateLimit({
        windowMs: 60_000,
        limit: 300,
        standardHeaders: "draft-7",
        legacyHeaders: false,
      }),
    );
  }

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "sistema-tickets-api", uptime: process.uptime() });
  });

  app.get("/health/ready", async (_req, res, next) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ status: "ready", database: "up" });
    } catch (error) {
      next(error);
    }
  });

  app.use("/api/v1/auth", authRouter);
  app.use("/api/v1/branding", brandingRouter);
  if (config.apiDocsEnabled) app.use("/api/v1", docsRouter);
  app.use("/api/v1/users", usersRouter);
  app.use("/api/v1/email", emailRouter);
  app.use("/api/v1/attachments", attachmentsRouter);
  app.use("/api/v1/tickets", ticketsRouter);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
