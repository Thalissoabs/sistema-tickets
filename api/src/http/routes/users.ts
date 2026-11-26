import { Router } from "express";
import { prisma } from "../../infra/db.js";
import { asyncHandler } from "../async-handler.js";
import { requireAuth, requireRole } from "../middlewares/auth.js";
import { createUserSchema, roleQuerySchema } from "../schemas/user.js";
import * as authService from "../../application/auth-service.js";

export const usersRouter = Router();

usersRouter.use(requireAuth);

usersRouter.post(
  "/",
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const input = createUserSchema.parse(req.body);
    const user = await authService.createUser(input);
    res.status(201).json({ user });
  }),
);

usersRouter.get(
  "/",
  requireRole("ADMIN", "AGENT"),
  asyncHandler(async (req, res) => {
    const { role } = roleQuerySchema.parse(req.query);
    const users = await prisma.user.findMany({
      where: { isActive: true, ...(role ? { role } : {}) },
      select: { id: true, name: true, email: true, role: true },
      orderBy: { name: "asc" },
    });
    res.json({ users });
  }),
);
