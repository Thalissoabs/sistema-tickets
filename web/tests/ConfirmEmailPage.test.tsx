import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ConfirmEmailPage } from "../src/pages/ConfirmEmailPage";
import { I18nProvider } from "../src/i18n";

const api = vi.hoisted(() => ({
  confirmEmailChange: vi.fn(),
  getAccessToken: vi.fn(() => null),
  updateMyLocale: vi.fn(),
}));

vi.mock("../src/api/client", () => ({
  ApiError: class ApiError extends Error {
    constructor(
      public readonly status: number,
      public readonly code: string,
      message: string,
    ) {
      super(message);
    }
  },
  ...api,
}));

vi.mock("../src/branding/BrandingContext", () => ({
  useBranding: () => ({ branding: { companyName: "SistemaTickets" }, loading: false }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  api.confirmEmailChange.mockResolvedValue({
    id: "user-1",
    email: "new@example.com",
    name: "User",
    role: "REQUESTER",
  });
});

function renderPage(entry: string) {
  return render(
    <I18nProvider>
      <MemoryRouter initialEntries={[entry]}>
        <ConfirmEmailPage />
      </MemoryRouter>
    </I18nProvider>,
  );
}

describe("ConfirmEmailPage", () => {
  it("confirms a valid token and links back to login", async () => {
    const user = userEvent.setup();
    const token = "a".repeat(43);
    renderPage(`/confirm-email?token=${token}`);

    await user.click(screen.getByRole("button", { name: "Confirm email change" }));

    await waitFor(() => expect(api.confirmEmailChange).toHaveBeenCalledWith(token));
    expect(await screen.findByRole("heading", { name: "Email updated" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in again" })).toHaveAttribute(
      "href",
      "/login?emailChanged=1",
    );
  });

  it("explains when the link has no token", () => {
    renderPage("/confirm-email");
    expect(screen.getByRole("heading", { name: "Link is not valid" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirm email change" })).not.toBeInTheDocument();
  });
});
