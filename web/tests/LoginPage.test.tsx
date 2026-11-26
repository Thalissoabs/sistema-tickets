import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LoginPage } from "../src/pages/LoginPage";
import { I18nProvider } from "../src/i18n";

const auth = vi.hoisted(() => ({
  signIn: vi.fn(),
  verifyMfa: vi.fn(),
}));

vi.mock("../src/auth/AuthContext", () => ({
  useAuth: () => ({
    user: null,
    loading: false,
    signIn: auth.signIn,
    verifyMfa: auth.verifyMfa,
  }),
}));

vi.mock("../src/branding/BrandingContext", () => ({
  useBranding: () => ({ branding: { companyName: "Acme", logoUrl: null, logoMime: null } }),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("LoginPage MFA flow", () => {
  it("asks for a TOTP code after a password challenge and then signs in", async () => {
    const user = userEvent.setup();
    auth.signIn.mockResolvedValue({ mfaRequired: true, challengeToken: "challenge-123" });
    auth.verifyMfa.mockResolvedValue(undefined);

    render(
      <I18nProvider>
        <MemoryRouter>
          <LoginPage />
        </MemoryRouter>
      </I18nProvider>,
    );

    await user.type(screen.getByLabelText("Email"), "admin@example.com");
    await user.type(screen.getByLabelText("Password"), "StrongPass123!");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("heading", { name: "Two-factor authentication" })).toBeInTheDocument();
    expect(screen.getByText(/admin@example.com/)).toBeInTheDocument();

    await user.type(screen.getByLabelText("Verification code"), "123456");
    await user.click(screen.getByRole("button", { name: "Verify and sign in" }));

    await waitFor(() =>
      expect(auth.verifyMfa).toHaveBeenCalledWith("challenge-123", "123456"),
    );
  });

  it("can switch to a recovery code", async () => {
    const user = userEvent.setup();
    auth.signIn.mockResolvedValue({ mfaRequired: true, challengeToken: "challenge-123" });

    render(
      <I18nProvider>
        <MemoryRouter>
          <LoginPage />
        </MemoryRouter>
      </I18nProvider>,
    );

    await user.type(screen.getByLabelText("Email"), "admin@example.com");
    await user.type(screen.getByLabelText("Password"), "StrongPass123!");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    await screen.findByRole("heading", { name: "Two-factor authentication" });

    await user.click(screen.getByRole("button", { name: "Use a recovery code instead" }));
    expect(screen.getByLabelText("Recovery code")).toBeInTheDocument();
  });
});
