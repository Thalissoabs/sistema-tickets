import { expect, test, type APIRequestContext } from "@playwright/test";

const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:8080";
const MAILPIT_URL = process.env.MAILPIT_URL ?? "http://localhost:8025";

async function resetLinkFor(email: string, request: APIRequestContext): Promise<string> {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const list = await request.get(`${MAILPIT_URL}/api/v1/messages?limit=100`);
    if (list.ok()) {
      const body = (await list.json()) as {
        messages?: Array<{ ID: string; Subject: string; To?: Array<{ Address?: string }> }>;
      };
      const messages = body.messages ?? [];
      for (const message of messages) {
        const recipients = (message.To ?? []).map((recipient) => recipient.Address ?? "");
        if (
          message.Subject.toLowerCase().includes("reset your") &&
          recipients.some((recipient) => recipient.toLowerCase() === email.toLowerCase())
        ) {
          const detail = await request.get(`${MAILPIT_URL}/api/v1/message/${message.ID}`);
          if (detail.ok()) {
            const content = (await detail.json()) as { Text?: string; HTML?: string };
            const text = `${content.Text ?? ""}\n${content.HTML ?? ""}`;
            const match = text.match(/https?:\/\/[^\s"'<>]+\/reset-password\?token=[A-Za-z0-9_-]+/);
            if (match?.[0]) return match[0];
          }
        }
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  throw new Error("Password reset email did not arrive in Mailpit");
}

test("requests a reset link, changes the password and signs in with it", async ({ page, request }) => {
  const email = `reset-${Date.now()}@tickets.local`;
  const oldPassword = "ResetOldPass123!";
  const newPassword = "ResetNewPass456!";

  const adminLogin = await request.post(`${BASE_URL}/api/v1/auth/login`, {
    data: { email: "admin@tickets.local", password: "admin12345" },
  });
  expect(adminLogin.ok()).toBeTruthy();
  const adminToken = (await adminLogin.json()).accessToken as string;

  const created = await request.post(`${BASE_URL}/api/v1/users`, {
    headers: { Authorization: `Bearer ${adminToken}` },
    data: { name: "Reset Tester", email, password: oldPassword, role: "REQUESTER" },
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

  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();

  const resetUrl = await resetLinkFor(email, request);
  await page.goto(resetUrl);
  await page.getByLabel("New password", { exact: true }).fill(newPassword);
  await page.getByLabel("Confirm new password").fill(newPassword);
  await page.getByRole("button", { name: "Reset password" }).click();
  await expect(page.getByRole("heading", { name: "Password updated" })).toBeVisible();

  const oldLogin = await request.post(`${BASE_URL}/api/v1/auth/login`, {
    data: { email, password: oldPassword },
  });
  expect(oldLogin.status()).toBe(401);

  const newLogin = await request.post(`${BASE_URL}/api/v1/auth/login`, {
    data: { email, password: newPassword },
  });
  expect(newLogin.ok()).toBeTruthy();
  expect((await newLogin.json()).accessToken).toEqual(expect.any(String));
});
