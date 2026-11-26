import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AdminEmailPage } from "../src/pages/AdminEmailPage";

const api = vi.hoisted(() => ({
  getEmailSettings: vi.fn(),
  updateEmailSettings: vi.fn(),
  sendTestEmail: vi.fn(),
}));

vi.mock("../src/api/client", () => ({
  ApiError: class ApiError extends Error {},
  ...api,
}));

vi.mock("../src/auth/AuthContext", () => ({
  useAuth: () => ({ user: { email: "admin@example.com" } }),
}));

const settings = {
  enabled: false,
  host: "smtp.example.com",
  port: 587,
  secure: "starttls" as const,
  username: "",
  fromName: "Support",
  fromEmail: "support@example.com",
  replyTo: "",
  passwordConfigured: false,
  lastTestAt: null,
  lastTestOk: null,
  lastTestError: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  api.getEmailSettings.mockResolvedValue(settings);
  api.updateEmailSettings.mockImplementation(async (input) => ({ ...settings, ...input }));
  api.sendTestEmail.mockResolvedValue({ messageId: "test", to: "admin@example.com" });
});

describe("AdminEmailPage", () => {
  it("loads and saves the SMTP settings", async () => {
    const user = userEvent.setup();
    render(<AdminEmailPage />);

    await screen.findByDisplayValue("smtp.example.com");
    await user.click(screen.getByRole("checkbox", { name: /Enable email notifications/ }));
    await user.clear(screen.getByLabelText("SMTP server"));
    await user.type(screen.getByLabelText("SMTP server"), "mail.example.com");
    await user.click(screen.getByRole("button", { name: "Save email settings" }));

    await waitFor(() => expect(api.updateEmailSettings).toHaveBeenCalledTimes(1));
    expect(api.updateEmailSettings.mock.calls[0]?.[0]).toMatchObject({
      enabled: true,
      host: "mail.example.com",
      port: 587,
      secure: "starttls",
      fromEmail: "support@example.com",
    });
    expect(await screen.findByText("Email settings saved.")).toBeInTheDocument();
  });

  it("sends a test to the logged-in admin", async () => {
    const user = userEvent.setup();
    render(<AdminEmailPage />);

    await screen.findByDisplayValue("smtp.example.com");
    await user.click(screen.getByRole("button", { name: "Send test email" }));

    await waitFor(() => expect(api.sendTestEmail).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("Test email sent to admin@example.com.")).toBeInTheDocument();
  });
});
