import { describe, expect, it } from "vitest";
import { t } from "../src/i18n/en";

describe("i18n", () => {
  it("interpolates values", () => {
    expect(t("tickets.count", { count: 3 })).toBe("3 tickets");
    expect(t("tickets.page", { page: 2, total: 5 })).toBe("Page 2 of 5");
  });

  it("keeps unknown placeholders visible", () => {
    expect(t("activity.STATUS_CHANGED", { actor: "Ana", from: "OPEN" })).toContain("{to}");
  });

  it("translates every status and priority", () => {
    expect(t("status.IN_PROGRESS")).toBe("In progress");
    expect(t("priority.URGENT")).toBe("Urgent");
    expect(t("category.NETWORK")).toBe("Network");
  });
});
