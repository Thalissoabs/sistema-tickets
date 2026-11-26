import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { PriorityBadge, StatusBadge } from "../src/components/Badges";

describe("badges", () => {
  it("renders the human status and the semantic class", () => {
    render(<StatusBadge status="IN_PROGRESS" />);
    const badge = screen.getByText("In progress");
    expect(badge).toHaveClass("badge", "badge--progress");
  });

  it("renders the priority label", () => {
    render(<PriorityBadge priority="URGENT" />);
    expect(screen.getByText("Urgent")).toHaveClass("badge--urgent");
  });
});
