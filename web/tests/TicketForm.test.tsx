import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TicketForm } from "../src/components/TicketForm";

describe("TicketForm", () => {
  it("shows field errors instead of submitting invalid data", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<TicketForm onSubmit={onSubmit} submitting={false} />);

    await user.click(screen.getByRole("button", { name: "Open ticket" }));

    expect(screen.getByText("Use at least 3 characters.")).toBeInTheDocument();
    expect(screen.getByText("Use at least 10 characters.")).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("submits the trimmed values", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<TicketForm onSubmit={onSubmit} submitting={false} />);

    await user.type(screen.getByLabelText(/Title/), "  VPN drops  ");
    await user.type(
      screen.getByLabelText(/Description/),
      "  It disconnects every ten minutes on the finance laptop.  ",
    );
    await user.selectOptions(screen.getByLabelText("Priority"), "HIGH");
    await user.click(screen.getByRole("button", { name: "Open ticket" }));

    expect(onSubmit).toHaveBeenCalledWith({
      title: "VPN drops",
      description: "It disconnects every ten minutes on the finance laptop.",
      priority: "HIGH",
      category: "OTHER",
    });
  });
});
