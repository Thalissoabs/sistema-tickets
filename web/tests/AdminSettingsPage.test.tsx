import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AdminSettingsPage } from "../src/pages/AdminSettingsPage";

const api = vi.hoisted(() => ({
  updateBranding: vi.fn(),
  removeBrandingLogo: vi.fn(),
}));

const branding = {
  companyName: "SistemaTickets",
  logoUrl: null as string | null,
  logoMime: null as string | null,
};

const refreshBranding = vi.fn();

vi.mock("../src/api/client", () => ({
  ApiError: class ApiError extends Error {},
  ...api,
}));

vi.mock("../src/branding/BrandingContext", () => ({
  useBranding: () => ({ branding, refreshBranding }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  branding.logoUrl = null;
  branding.logoMime = null;
  api.updateBranding.mockResolvedValue({ ...branding, companyName: "Acme Support" });
  api.removeBrandingLogo.mockResolvedValue(branding);
});

describe("AdminSettingsPage", () => {
  it("submits the company name", async () => {
    render(<AdminSettingsPage />);
    fireEvent.change(screen.getByLabelText("Company name"), { target: { value: "Acme Support" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(api.updateBranding).toHaveBeenCalledTimes(1));
    const data = api.updateBranding.mock.calls[0]?.[0] as FormData;
    expect(data.get("companyName")).toBe("Acme Support");
    expect(await screen.findByText("Branding updated.")).toBeInTheDocument();
    expect(refreshBranding).toHaveBeenCalled();
  });

  it("removes an existing logo", async () => {
    branding.logoUrl = "http://localhost:3001/api/v1/branding/logo?v=1";
    branding.logoMime = "image/png";
    render(<AdminSettingsPage />);

    fireEvent.click(screen.getByRole("button", { name: "Remove logo" }));
    await waitFor(() => expect(api.removeBrandingLogo).toHaveBeenCalled());
    expect(await screen.findByText("Logo removed.")).toBeInTheDocument();
  });
});
