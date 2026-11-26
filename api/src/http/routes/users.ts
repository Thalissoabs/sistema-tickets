import { Router } from "express";
import { asyncHandler } from "../async-handler.js";
import { requireAuth, requireRole } from "../middlewares/auth.js";
import { ForbiddenError, NotFoundError } from "../errors.js";
import {
  createUserSchema,
  listUsersQuerySchema,
  resetPasswordSchema,
  updateUserSchema,
} from "../schemas/user.js";
import * as authService from "../../application/auth-service.js";
import * as userService from "../../application/user-service.js";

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
    const query = listUsersQuerySchema.parse(req.query);
    if (query.includeInactive === "true" && req.user?.role !== "ADMIN") {
      throw new ForbiddenError("Only admins can list inactive users");
    }

    const users = await userService.listUsers({
      role: query.role,
      includeInactive: query.includeInactive === "true",
    });
    res.json({ users });
  }),
);

usersRouter.patch(
  "/:id",
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const id = req.params.id;
    if (!id) throw new NotFoundError("User not found");
    const input = updateUserSchema.parse(req.body);
    const user = await userService.updateUser(id, input, req.user!.id);
    res.json({ user });
  }),
);

usersRouter.post(
  "/:id/password",
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const id = req.params.id;
    if (!id) throw new NotFoundError("User not found");
    const input = resetPasswordSchema.parse(req.body);
    await userService.resetUserPassword(id, input.password);
    res.status(204).end();
  }),
);
