import { expect, test } from "@playwright/test";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { login, users } from "./helpers";

const here = path.dirname(fileURLToPath(import.meta.url));

test("attaches files to a ticket and a comment, and configures SMTP with a test email", async ({
  page,
}) => {
  const stamp = Date.now();
  await login(page, users.admin);

  await page.goto("/tickets/new");
  await page.locator("#ticket-title").fill(`Attachment E2E ${stamp}`);
  await page
    .locator("#ticket-description")
    .fill("A ticket created by the browser test with a PDF attachment.");
  await page.locator("#new-ticket-attachments").setInputFiles(path.join(here, "fixtures", "sample.pdf"));
  await page.getByRole("button", { name: "Open ticket" }).click();
  await page.waitForURL(/\/tickets\/[^/]+$/);

  await expect(page.getByRole("link", { name: "sample.pdf" })).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "sample.pdf" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("sample.pdf");

  await page.locator("#comment-body").fill("A comment with an attached PDF.");
  await page.locator("#comment-attachments").setInputFiles(path.join(here, "fixtures", "sample.pdf"));
  await page.getByRole("button", { name: "Add comment" }).click();
  await expect(page.locator(".comment").getByRole("link", { name: "sample.pdf" })).toBeVisible();

  await page.getByRole("link", { name: "Email" }).click();
  await expect(page.getByRole("heading", { name: "Email notifications" })).toBeVisible();
  await page.getByLabel("SMTP server").fill("mailpit");
  await page.getByLabel("Port").fill("1025");
  await page.getByLabel("Security").selectOption("none");
  await page.getByLabel("Enable email notifications").check();
  await page.getByLabel("Sender name").fill("SistemaTickets Support");
  await page.getByLabel("Sender email").fill("support@example.test");
  await page.getByRole("button", { name: "Save email settings" }).click();
  await expect(page.getByText("Email settings saved.")).toBeVisible();

  await page.getByRole("button", { name: "Send test email" }).click();
  await expect(page.getByText(/Test email sent to/)).toBeVisible();
});
