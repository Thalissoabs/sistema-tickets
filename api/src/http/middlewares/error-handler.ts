import type { NextFunction, Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { MulterError } from "multer";
import { ZodError } from "zod";
import { isAppError } from "../errors.js";
import { ERROR_CODES } from "../error-codes.js";
import { logger } from "../../infra/logger.js";

export function errorHandler(
  error: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const requestId = res.locals.requestId as string | undefined;

  if (error instanceof SyntaxError && "body" in error) {
    res.status(400).json({
      error: { code: ERROR_CODES.INVALID_JSON, message: "Request body is not valid JSON" },
      requestId,
    });
    return;
  }

  if (error instanceof MulterError) {
    const tooLarge = error.code === "LIMIT_FILE_SIZE";
    res.status(tooLarge ? 413 : 422).json({
      error: {
        code: tooLarge ? ERROR_CODES.PAYLOAD_TOO_LARGE : ERROR_CODES.UPLOAD_ERROR,
        message: tooLarge
          ? "File is too large"
          : error.code === "LIMIT_FILE_COUNT"
            ? "Too many files in one upload"
            : error.message,
      },
      requestId,
    });
    return;
  }

  if (error instanceof ZodError) {
    res.status(422).json({
      error: { code: ERROR_CODES.VALIDATION_ERROR, message: "Invalid request payload", details: error.flatten() },
      requestId,
    });
    return;
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      res.status(409).json({
        error: { code: ERROR_CODES.CONFLICT, message: "Resource already exists", details: error.meta },
        requestId,
      });
      return;
    }
    if (error.code === "P2025") {
      res.status(404).json({
        error: { code: ERROR_CODES.NOT_FOUND, message: "Resource not found" },
        requestId,
      });
      return;
    }
  }

  if (isAppError(error)) {
    res.status(error.statusCode).json({
      error: { code: error.code, message: error.message, details: error.details },
      requestId,
    });
    return;
  }

  logger.error({ err: error, method: req.method, url: req.originalUrl, requestId }, "Unhandled error");
  res.status(500).json({
    error: { code: ERROR_CODES.INTERNAL_ERROR, message: "Internal server error" },
    requestId,
  });
}
