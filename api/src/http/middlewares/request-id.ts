import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";

/**
 * Client correlation ids are accepted only as a logging aid, capped in length;
 * they never participate in authentication or authorization.
 */
export function requestId(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header("x-request-id");
  const id = incoming && incoming.length <= 100 ? incoming : randomUUID();
  res.locals.requestId = id;
  res.setHeader("x-request-id", id);
  next();
}
