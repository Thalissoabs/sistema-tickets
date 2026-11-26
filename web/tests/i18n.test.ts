import { afterEach, describe, expect, it } from "vitest";
import { en } from "../src/i18n/en";
import { ptBR } from "../src/i18n/pt-BR";
import { setActiveLocale, t } from "../src/i18n";

afterEach(() => {
  setActiveLocale("en");
});

describe("i18n", () => {
  it("has the same keys in English and Brazilian Portuguese", () => {
    expect(Object.keys(ptBR).sort()).toEqual(Object.keys(en).sort());
  });

  it("switches locale without losing interpolation", () => {
    setActiveLocale("pt-BR");
    expect(t("auth.title")).toBe("Entrar");
    expect(t("tickets.count", { count: 3 })).toBe("3 chamados");
    setActiveLocale("en");
    expect(t("tickets.count", { count: 3 })).toBe("3 tickets");
  });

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
