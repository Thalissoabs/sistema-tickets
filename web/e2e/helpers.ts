import { expect, type Page } from "@playwright/test";

export const users = {
  admin: { email: "admin@tickets.local", password: "admin12345" },
  requester: { email: "requester@tickets.local", password: "requester12345" },
} as const;

export async function login(page: Page, user: { email: string; password: string }): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Password").fill(user.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible({ timeout: 15_000 });
}

export async function logout(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
}

export async function openTicketByTitle(page: Page, title: string): Promise<void> {
  await page.getByLabel("Search by title or description").fill(title);
  const link = page.getByRole("link", { name: title });
  await expect(link).toBeVisible();
  await link.click();
  await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
}
