import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SecurityPage } from "../src/pages/SecurityPage";

const api = vi.hoisted(() => ({
  getMfaStatus: vi.fn(),
  setupMfa: vi.fn(),
  enableMfa: vi.fn(),
  disableMfa: vi.fn(),
  regenerateRecoveryCodes: vi.fn(),
  requestEmailChange: vi.fn(),
}));

vi.mock("../src/api/client", () => ({
  ApiError: class ApiError extends Error {},
  ...api,
}));

vi.mock("../src/auth/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "user-1", email: "old@example.com", name: "Old User", role: "REQUESTER" },
    refreshUser: vi.fn().mockResolvedValue(undefined),
  }),
}));

vi.mock("qrcode", () => ({
  toDataURL: () => Promise.resolve("data:image/png;base64,AAAA"),
}));

beforeEach(() => {
  vi.clearAllMocks();
  api.getMfaStatus.mockResolvedValue({ enabled: false, recoveryCodesRemaining: 0 });
  api.setupMfa.mockResolvedValue({
    secret: "JBSWY3DPEHPK3PXP",
    otpauthUrl: "otpauth://totp/Acme:admin@example.com?secret=JBSWY3DPEHPK3PXP",
  });
  api.enableMfa.mockResolvedValue([
    "ABCDE-12345",
    "FGHIJ-67890",
    "KLMNO-12345",
  ]);
  api.requestEmailChange.mockResolvedValue(undefined);
});

describe("SecurityPage", () => {
  it("requests an email change with the current password", async () => {
    const user = userEvent.setup();
    render(<SecurityPage />);

    await screen.findByRole("heading", { name: "Security" });
    await user.type(screen.getByLabelText("New email"), "new@example.com");
    await user.type(screen.getByLabelText("Current password"), "StrongPass123!");
    await user.click(screen.getByRole("button", { name: "Send confirmation link" }));

    await waitFor(() =>
      expect(api.requestEmailChange).toHaveBeenCalledWith("new@example.com", "StrongPass123!"),
    );
    expect(
      await screen.findByText("Check the new inbox. The confirmation link expires in 30 minutes."),
    ).toBeInTheDocument();
  });

  it("shows the setup QR and recovery codes after enabling MFA", async () => {
    const user = userEvent.setup();
    render(<SecurityPage />);

    await screen.findByRole("heading", { name: "Security" });
    await user.click(screen.getByRole("button", { name: "Set up authenticator" }));

    expect(await screen.findByText("JBSWY3DPEHPK3PXP")).toBeInTheDocument();
    expect(screen.getByAltText("QR code for authenticator setup")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Enter the 6-digit code from the app"), "123456");
    await user.click(screen.getByRole("button", { name: "Enable MFA" }));

    await waitFor(() => expect(api.enableMfa).toHaveBeenCalledWith("JBSWY3DPEHPK3PXP", "123456"));
    expect(await screen.findByText("ABCDE-12345")).toBeInTheDocument();
    expect(screen.getByText("FGHIJ-67890")).toBeInTheDocument();
  });
});
