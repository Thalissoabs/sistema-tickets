import { expect, test } from "@playwright/test";
import { login, logout, openTicketByTitle, users } from "./helpers";

test("dashboard shows live metrics and links to a filtered queue", async ({ page }) => {
  await login(page, users.admin);
  await page.getByRole("link", { name: "Dashboard" }).click();

  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
  await expect(page.getByText("Total tickets")).toBeVisible();
  await expect(page.getByText("Response targets")).toBeVisible();

  await page.locator('a[href="/tickets?status=OPEN"]').click();
  await expect(page).toHaveURL(/\/tickets\?status=OPEN$/);
  await expect(page.locator("#filter-status")).toHaveValue("OPEN");
  await expect(page.locator("tbody tr").first()).toBeVisible();
});

test("requester creates a ticket, admin replies, requester sees the reply", async ({ page }) => {
  const title = `E2E printer issue ${Date.now()}`;

  await login(page, users.requester);
  await expect(page.getByRole("heading", { name: "My tickets" })).toBeVisible();
  await page.getByRole("link", { name: "New ticket" }).click();

  await page.locator("#ticket-title").fill(title);
  await page
    .locator("#ticket-description")
    .fill("The finance printer jams on every duplex job since this morning.");
  await page.locator("#ticket-priority").selectOption("HIGH");
  await page.getByRole("button", { name: "Open ticket" }).click();

  await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
  await expect(page.locator(".ticket-head").getByText("Open", { exact: true })).toBeVisible();

  await logout(page);
  await login(page, users.admin);
  await openTicketByTitle(page, title);

  await expect(
    page.locator("#action-assignee").locator("option", { hasText: "Support Agent" }),
  ).toHaveCount(1);
  await page.locator("#action-status").selectOption("IN_PROGRESS");
  await page.locator("#action-assignee").selectOption({ label: "Support Agent" });
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Ticket updated.")).toBeVisible();

  const reply = "E2E: replacement fuser ordered, tracking sent to the requester.";
  await page.locator("#comment-body").fill(reply);
  await page.getByRole("button", { name: "Add comment" }).click();
  await expect(page.getByText(reply)).toBeVisible();

  await logout(page);
  await login(page, users.requester);
  await openTicketByTitle(page, title);

  await expect(page.locator(".ticket-head").getByText("In progress", { exact: true })).toBeVisible();
  await expect(page.getByText(reply)).toBeVisible();
});

test("requesters cannot reach the staff dashboard", async ({ page }) => {
  await login(page, users.requester);

  await expect(page.getByRole("heading", { name: "My tickets" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Dashboard" })).toHaveCount(0);

  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "My tickets" })).toBeVisible();
});

test("empty login is blocked by native validation", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("alert")).toHaveCount(0);
  const valid = await page.locator("#email").evaluate((element) => {
    return (element as HTMLInputElement).validity.valid;
  });
  expect(valid).toBe(false);
});
