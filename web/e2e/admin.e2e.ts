import { expect, test } from "@playwright/test";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { login, logout, users } from "./helpers";

const here = path.dirname(fileURLToPath(import.meta.url));

test("admin manages users and company branding", async ({ page }) => {
  const stamp = Date.now();
  const email = `e2e-user-${stamp}@example.com`;
  const name = `E2E User ${stamp}`;

  await login(page, users.admin);
  await page.getByRole("link", { name: "Users" }).click();
  await expect(page.getByRole("heading", { name: "Users", level: 1 })).toBeVisible();

  await page.getByRole("button", { name: "New user" }).click();
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Temporary password").fill("E2eStrongPass123!");
  await page.getByLabel("Confirm password").fill("E2eStrongPass123!");
  await page.getByLabel("Role").selectOption("REQUESTER");
  await page.getByRole("button", { name: "Create user" }).click();
  await expect(page.getByText("User created.")).toBeVisible();
  await expect(page.getByText(email)).toBeVisible();

  const row = page.locator("tbody tr").filter({ hasText: email });
  await row.getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("Name").fill(`${name} Updated`);
  await page.getByLabel("Role").selectOption("AGENT");
  await page.getByLabel("Active").uncheck();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("User saved.")).toBeVisible();
  await expect(row.getByText("Inactive")).toBeVisible();

  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Company branding" })).toBeVisible();
  await page.getByLabel("Company name").fill("Acme QA");
  await page.locator("#branding-logo").setInputFiles(path.join(here, "fixtures", "acme-logo.png"));
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Branding updated.")).toBeVisible();
  await expect(page.locator(".header .brand__text strong")).toHaveText("Acme QA");
  await expect(page.locator(".header .brand__mark img")).toHaveCount(1);

  await page.getByRole("button", { name: "Remove logo" }).click();
  await expect(page.getByText("Logo removed.")).toBeVisible();
  await expect(page.locator(".header .brand__mark img")).toHaveCount(0);

  await page.getByLabel("Company name").fill("SistemaTickets");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.locator(".header .brand__text strong")).toHaveText("SistemaTickets");

  await logout(page);
});
