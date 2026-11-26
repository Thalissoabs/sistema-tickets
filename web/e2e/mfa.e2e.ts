import { expect, test } from "@playwright/test";
import * as OTPAuth from "otpauth";
import { login, logout } from "./helpers";

const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:8080";

function totp(secret: string): string {
  return new OTPAuth.TOTP({
    issuer: "SistemaTickets",
    label: "e2e",
    secret: OTPAuth.Secret.fromBase32(secret),
    digits: 6,
    period: 30,
  }).generate();
}

test("enables TOTP and signs in with an authenticator and a recovery code", async ({
  page,
  request,
}) => {
  const email = `mfa-${Date.now()}@tickets.local`;
  const password = "MfaTestPass123!";

  const adminLogin = await request.post(`${BASE_URL}/api/v1/auth/login`, {
    data: { email: "admin@tickets.local", password: "admin12345" },
  });
  expect(adminLogin.ok()).toBeTruthy();
  const adminToken = (await adminLogin.json()).accessToken as string;

  const created = await request.post(`${BASE_URL}/api/v1/users`, {
    headers: { Authorization: `Bearer ${adminToken}` },
    data: { name: "MFA Tester", email, password, role: "AGENT" },
  });
  expect(created.status()).toBe(201);

  await login(page, { email, password });
  await page.getByRole("link", { name: "Security" }).click();
  await expect(page.getByRole("heading", { name: "Security" })).toBeVisible();
  await page.getByRole("button", { name: "Set up authenticator" }).click();

  const secret = (await page.locator("#mfa-secret").innerText()).trim();
  expect(secret.length).toBeGreaterThan(15);
  await page.getByLabel("Enter the 6-digit code from the app").fill(totp(secret));
  await page.getByRole("button", { name: "Enable MFA" }).click();

  await expect(page.getByText("Two-factor authentication is enabled.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Recovery codes" })).toBeVisible();
  const recoveryCode = (await page.locator(".recovery-codes code").first().innerText()).trim();
  expect(recoveryCode).toMatch(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/);

  await logout(page);

  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Two-factor authentication" })).toBeVisible();
  await page.getByLabel("Verification code").fill(totp(secret));
  await page.getByRole("button", { name: "Verify and sign in" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await logout(page);

  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("button", { name: "Use a recovery code instead" }).click();
  await page.getByLabel("Recovery code").fill(recoveryCode);
  await page.getByRole("button", { name: "Verify and sign in" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
});
