import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { DashboardPage } from "../src/pages/DashboardPage";
import * as api from "../src/api/client";
import type { Stats, Ticket } from "../src/types";

vi.mock("../src/api/client", () => ({
  getStats: vi.fn(),
  listTickets: vi.fn(),
}));

vi.mock("../src/auth/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "u1", name: "Agent", email: "agent@example.com", role: "AGENT", mfaEnabled: true },
  }),
}));

const stats: Stats = {
  total: 12,
  byStatus: { OPEN: 4, IN_PROGRESS: 3, RESOLVED: 2, CLOSED: 3 },
  overdue: 2,
  avgResolutionHours: 18.4,
};

function ticket(overrides: Partial<Ticket>): Ticket {
  return {
    id: "t1",
    number: 1,
    reference: "TK-0001",
    title: "Ticket",
    description: "",
    status: "OPEN",
    priority: "MEDIUM",
    category: "OTHER",
    dueAt: "2030-01-02T10:00:00.000Z",
    resolvedAt: null,
    closedAt: null,
    createdAt: "2029-12-30T10:00:00.000Z",
    updatedAt: "2029-12-30T10:00:00.000Z",
    createdBy: { id: "u1", name: "Ana", email: "ana@example.com" },
    assignedTo: null,
    ...overrides,
  };
}

const openTicket = ticket({ id: "open-1", reference: "TK-0001", title: "VPN drops every hour" });
const progressTicket = ticket({
  id: "progress-1",
  reference: "TK-0002",
  title: "New starter laptop",
  status: "IN_PROGRESS",
  priority: "HIGH",
  dueAt: "2030-01-01T10:00:00.000Z",
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getStats).mockResolvedValue(stats);
  vi.mocked(api.listTickets).mockImplementation(async (filters = {}) => {
    const data = filters.status === "IN_PROGRESS" ? [progressTicket] : [openTicket];
    return { data, meta: { page: 1, pageSize: 5, total: data.length, totalPages: 1 } };
  });
});

describe("DashboardPage", () => {
  it("shows the queue summary and the next deadlines", async () => {
    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Total tickets")).toBeInTheDocument();
    expect(screen.getByText("12")).toBeInTheDocument();
    expect(within(screen.getByText("Active").closest("div")!).getByText("7")).toBeInTheDocument();
    expect(within(screen.getByText("Overdue").closest("div")!).getByText("2")).toBeInTheDocument();
    expect(screen.getByText("18.4 h")).toBeInTheDocument();

    expect(screen.getByText("VPN drops every hour")).toBeInTheDocument();
    expect(screen.getByText("New starter laptop")).toBeInTheDocument();

    const openLink = screen
      .getAllByRole("link")
      .find((link) => link.getAttribute("href") === "/tickets?status=OPEN");
    expect(openLink).toBeDefined();
  });

  it("recovers from a failed load when the user retries", async () => {
    const user = userEvent.setup();
    vi.mocked(api.getStats).mockRejectedValueOnce(new Error("network down"));

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    expect(
      await screen.findByText("We could not load the dashboard. Try again."),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("18.4 h")).toBeInTheDocument();
  });

  it("explains an empty attention list", async () => {
    vi.mocked(api.listTickets).mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 5, total: 0, totalPages: 1 },
    });

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Nothing waiting right now.")).toBeInTheDocument();
  });
});
