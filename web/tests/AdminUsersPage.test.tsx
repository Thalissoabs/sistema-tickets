import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AdminUsersPage } from "../src/pages/AdminUsersPage";

const users = [
  {
    id: "admin-1",
    name: "Alice Admin",
    email: "alice@example.com",
    role: "ADMIN" as const,
    isActive: true,
    createdAt: "2026-11-01T10:00:00.000Z",
  },
  {
    id: "agent-1",
    name: "Bob Agent",
    email: "bob@example.com",
    role: "AGENT" as const,
    isActive: true,
    createdAt: "2026-11-02T10:00:00.000Z",
  },
];

const api = vi.hoisted(() => ({
  listUsers: vi.fn(),
  createUser: vi.fn(),
  updateUser: vi.fn(),
  resetUserPassword: vi.fn(),
}));

vi.mock("../src/api/client", () => ({
  ApiError: class ApiError extends Error {},
  ...api,
}));

vi.mock("../src/auth/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "admin-1", name: "Alice Admin", email: "alice@example.com", role: "ADMIN" },
    loading: false,
    signIn: vi.fn(),
    signOut: vi.fn(),
  }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  api.listUsers.mockResolvedValue(users);
  api.updateUser.mockResolvedValue({ ...users[1], name: "Bob Lead", role: "ADMIN" });
  api.createUser.mockResolvedValue({ id: "new-1", name: "Carol", email: "carol@example.com", role: "REQUESTER" });
  api.resetUserPassword.mockResolvedValue(undefined);
});

function renderPage() {
  return render(
    <MemoryRouter>
      <AdminUsersPage />
    </MemoryRouter>,
  );
}

describe("AdminUsersPage", () => {
  it("lists active and inactive users with status", async () => {
    api.listUsers.mockResolvedValue([
      ...users,
      { ...users[1], id: "inactive-1", name: "Bob Inactive", isActive: false },
    ]);
    renderPage();

    expect(await screen.findByText("Alice Admin")).toBeInTheDocument();
    expect(screen.getByText("Bob Agent")).toBeInTheDocument();
    expect(screen.getByText("Inactive")).toBeInTheDocument();
    expect(api.listUsers).toHaveBeenCalledWith(true);
  });

  it("edits a user's name, role and active state", async () => {
    renderPage();
    await screen.findByText("Bob Agent");

    const editBob = screen.getAllByRole("button", { name: "Edit" })[1]!;
    fireEvent.click(editBob);
    expect(await screen.findByRole("heading", { name: "Edit user" })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Bob Lead" } });
    fireEvent.change(screen.getByLabelText("Role"), { target: { value: "ADMIN" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(api.updateUser).toHaveBeenCalledWith("agent-1", {
      name: "Bob Lead",
      role: "ADMIN",
      isActive: true,
    }));
    expect(await screen.findByText("User saved.")).toBeInTheDocument();
  });

  it("creates a user and resets a password", async () => {
    renderPage();
    await screen.findByText("Bob Agent");

    fireEvent.click(screen.getByRole("button", { name: "New user" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Carol" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "carol@example.com" } });
    fireEvent.change(screen.getByLabelText("Temporary password"), { target: { value: "StrongPass123!" } });
    fireEvent.change(screen.getByLabelText("Confirm password"), { target: { value: "StrongPass123!" } });
    fireEvent.click(screen.getByRole("button", { name: "Create user" }));

    await waitFor(() => expect(api.createUser).toHaveBeenCalledWith({
      name: "Carol",
      email: "carol@example.com",
      password: "StrongPass123!",
      role: "REQUESTER",
    }));

    fireEvent.click(screen.getAllByRole("button", { name: "Reset password" })[1]!);
    const panel = (await screen.findByRole("heading", { name: /Reset password/ })).closest("section");
    if (!panel) throw new Error("reset panel not found");
    fireEvent.change(within(panel).getByLabelText("New password"), {
      target: { value: "NewStrongPass456!" },
    });
    fireEvent.change(within(panel).getByLabelText("Confirm password"), {
      target: { value: "NewStrongPass456!" },
    });
    fireEvent.click(within(panel).getByRole("button", { name: "Reset password" }));
    await waitFor(() => expect(api.resetUserPassword).toHaveBeenCalledWith("agent-1", "NewStrongPass456!"));
  });
});
