import { expect, test, type APIRequestContext } from "@playwright/test";
import { login, logout } from "./helpers";

const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:8080";
const MAILPIT_URL = process.env.MAILPIT_URL ?? "http://localhost:8025";

async function verificationLinkFor(email: string, request: APIRequestContext): Promise<string> {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const list = await request.get(`${MAILPIT_URL}/api/v1/messages?limit=100`);
    if (list.ok()) {
      const body = (await list.json()) as {
        messages?: Array<{ ID: string; Subject: string; To?: Array<{ Address?: string }> }>;
      };
      for (const message of body.messages ?? []) {
        const recipients = (message.To ?? []).map((recipient) => recipient.Address ?? "");
        if (
          message.Subject.toLowerCase().includes("confirm your new") &&
          recipients.some((recipient) => recipient.toLowerCase() === email.toLowerCase())
        ) {
          const detail = await request.get(`${MAILPIT_URL}/api/v1/message/${message.ID}`);
          if (detail.ok()) {
            const content = (await detail.json()) as { Text?: string; HTML?: string };
            const text = `${content.Text ?? ""}\n${content.HTML ?? ""}`;
            const match = text.match(/https?:\/\/[^\s"'<>]+\/confirm-email\?token=[A-Za-z0-9_-]+/);
            if (match?.[0]) return match[0];
          }
        }
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  throw new Error("Email change link did not arrive in Mailpit");
}

test("changes the sign-in email after verification and revokes the old session", async ({ page, request }) => {
  const oldEmail = `email-old-${Date.now()}@tickets.local`;
  const newEmail = `email-new-${Date.now()}@tickets.local`;
  const password = "EmailChangePass123!";

  const adminLogin = await request.post(`${BASE_URL}/api/v1/auth/login`, {
    data: { email: "admin@tickets.local", password: "admin12345" },
  });
  expect(adminLogin.ok()).toBeTruthy();
  const adminToken = (await adminLogin.json()).accessToken as string;

  const created = await request.post(`${BASE_URL}/api/v1/users`, {
    headers: { Authorization: `Bearer ${adminToken}` },
    data: { name: "Email Changer", email: oldEmail, password, role: "REQUESTER" },
  });
  expect(created.status()).toBe(201);

  const smtp = await request.put(`${BASE_URL}/api/v1/email`, {
    headers: { Authorization: `Bearer ${adminToken}` },
    data: {
      enabled: true,
      host: "mailpit",
      port: 1025,
      secure: "none",
      username: "",
      fromName: "SistemaTickets",
      fromEmail: "support@example.test",
      replyTo: "",
    },
  });
  expect(smtp.ok()).toBeTruthy();

  await login(page, { email: oldEmail, password });
  await page.getByRole("link", { name: "Security" }).click();
  await expect(page.getByRole("heading", { name: "Security", level: 1 })).toBeVisible();
  await expect(page.getByText(`Current email: ${oldEmail}`)).toBeVisible();

  await page.getByLabel("New email").fill(newEmail);
  await page.getByLabel("Current password").fill(password);
  await page.getByRole("button", { name: "Send confirmation link" }).click();
  await expect(
    page.getByText("Check the new inbox. The confirmation link expires in 30 minutes."),
  ).toBeVisible();

  const link = await verificationLinkFor(newEmail, request);
  await page.goto(link);
  await expect(page.getByRole("heading", { name: "Confirm new email" })).toBeVisible();
  await page.getByRole("button", { name: "Confirm email change" }).click();
  await expect(page.getByRole("heading", { name: "Email updated" })).toBeVisible();

  await page.getByRole("link", { name: "Sign in again" }).click();
  await expect(page).toHaveURL(/\/login\?emailChanged=1/);
  await expect(page.getByText("Your email was updated. Sign in with the new address.")).toBeVisible();

  const oldLogin = await request.post(`${BASE_URL}/api/v1/auth/login`, {
    data: { email: oldEmail, password },
  });
  expect(oldLogin.status()).toBe(401);

  await page.getByLabel("Email").fill(newEmail);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await logout(page);
});
