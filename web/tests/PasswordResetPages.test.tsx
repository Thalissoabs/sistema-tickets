import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { I18nProvider } from "../src/i18n";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ForgotPasswordPage } from "../src/pages/ForgotPasswordPage";
import { ResetPasswordPage } from "../src/pages/ResetPasswordPage";

const api = vi.hoisted(() => ({
  requestPasswordReset: vi.fn(),
  resetPassword: vi.fn(),
}));

vi.mock("../src/api/client", () => ({
  ApiError: class ApiError extends Error {
    constructor(
      public status: number,
      public code: string,
      message: string,
    ) {
      super(message);
    }
  },
  ...api,
}));

vi.mock("../src/branding/BrandingContext", () => ({
  useBranding: () => ({ branding: { companyName: "Acme", logoUrl: null, logoMime: null } }),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("password reset pages", () => {
  it("shows the generic confirmation after requesting a link", async () => {
    const user = userEvent.setup();
    api.requestPasswordReset.mockResolvedValue("If an account exists...");

    render(
      <I18nProvider>
        <MemoryRouter>
        <ForgotPasswordPage />
        </MemoryRouter>
      </I18nProvider>,
    );

    await user.type(screen.getByLabelText("Email"), "user@example.com");
    await user.click(screen.getByRole("button", { name: "Send reset link" }));

    expect(await screen.findByText("Check your inbox")).toBeInTheDocument();
    expect(api.requestPasswordReset).toHaveBeenCalledWith("user@example.com", "en");
  });

  it("validates matching passwords before calling the API", async () => {
    const user = userEvent.setup();

    render(
      <I18nProvider>
        <MemoryRouter initialEntries={["/reset-password?token=abcdefghijklmnopqrstuvwxyz0123456789"]}>
        <ResetPasswordPage />
        </MemoryRouter>
      </I18nProvider>,
    );

    await user.type(screen.getByLabelText("New password"), "NewStrongPass123!!");
    await user.type(screen.getByLabelText("Confirm new password"), "DifferentPass123");
    await user.click(screen.getByRole("button", { name: "Reset password" }));

    expect(await screen.findByText("The passwords do not match.")).toBeInTheDocument();
    expect(api.resetPassword).not.toHaveBeenCalled();
  });

  it("submits the token and new password", async () => {
    const user = userEvent.setup();
    api.resetPassword.mockResolvedValue("Password updated.");

    render(
      <I18nProvider>
        <MemoryRouter initialEntries={["/reset-password?token=abcdefghijklmnopqrstuvwxyz0123456789"]}>
        <ResetPasswordPage />
        </MemoryRouter>
      </I18nProvider>,
    );

    await user.type(screen.getByLabelText("New password"), "NewStrongPass123!!");
    await user.type(screen.getByLabelText("Confirm new password"), "NewStrongPass123!!");
    await user.click(screen.getByRole("button", { name: "Reset password" }));

    await waitFor(() =>
      expect(api.resetPassword).toHaveBeenCalledWith(
        "abcdefghijklmnopqrstuvwxyz0123456789",
        "NewStrongPass123!!",
      ),
    );
    expect(await screen.findByText("Password updated")).toBeInTheDocument();
  });
});
