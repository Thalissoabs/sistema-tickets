import { createRequire } from "node:module";
import { chromium } from "playwright";

const require = createRequire(import.meta.url);
const axePath = require.resolve("axe-core/axe.min.js");
const base = process.env.E2E_BASE_URL ?? "http://localhost:8080";

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await context.newPage();

let failures = 0;

async function audit(name) {
  await page.addScriptTag({ path: axePath });
  const violations = await page.evaluate(async () => {
    const result = await axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
    });
    return result.violations.map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      help: violation.help,
      nodes: violation.nodes.map((node) => node.target.join(" ")),
    }));
  });

  if (violations.length === 0) {
    console.log(`✓ ${name}: 0 violations`);
    return;
  }

  failures += violations.length;
  console.log(`✗ ${name}: ${violations.length} violation(s)`);
  console.log(JSON.stringify(violations, null, 2));
}

try {
  await page.goto(`${base}/login`);
  await audit("login");

  await page.fill("#email", "admin@tickets.local");
  await page.fill("#password", "admin12345");
  await page.click('button[type="submit"]');
  await page.waitForURL(`${base}/`);

  await page.goto(`${base}/admin/users`);
  await page.getByRole("heading", { name: "Users", level: 1 }).waitFor();
  await audit("admin-users");

  await page.goto(`${base}/admin/settings`);
  await page.getByRole("heading", { name: "Company branding" }).waitFor();
  await audit("admin-settings");

  await page.goto(`${base}/admin/email`);
  await page.getByRole("heading", { name: "Email notifications" }).waitFor();
  await audit("admin-email");

  await page.goto(`${base}/forgot-password`);
  await audit("forgot-password");
  await page.goto(`${base}/reset-password`);
  await audit("reset-password");
  await page.goto(`${base}/confirm-email`);
  await audit("confirm-email");

  await page.goto(`${base}/account/security`);
  await audit("account-security");

  await page.goto(`${base}/tickets`);
  await page
    .locator("table tbody tr")
    .first()
    .waitFor({ state: "visible", timeout: 10_000 })
    .catch(() => undefined);
  const firstTicket = page.locator("table tbody tr a.table__title").first();
  if ((await firstTicket.count()) > 0) {
    await firstTicket.click();
    await page.waitForURL(/\/tickets\/[^/]+$/);
    await audit("ticket-detail-attachments");
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${base}/admin/users`);
  await page.getByRole("heading", { name: "Users", level: 1 }).waitFor();
  await audit("admin-users-mobile");

  await page.goto(`${base}/admin/settings`);
  await page.getByRole("heading", { name: "Company branding" }).waitFor();
  await audit("admin-settings-mobile");

  await page.goto(`${base}/admin/email`);
  await page.getByRole("heading", { name: "Email notifications" }).waitFor();
  await audit("admin-email-mobile");

  await page.goto(`${base}/account/security`);
  await page.getByRole("heading", { name: "Security", level: 1 }).waitFor();
  await audit("account-security-mobile");

  await page.setViewportSize({ width: 1280, height: 900 });
  // eslint-disable-next-line no-undef
  await page.evaluate(() => localStorage.setItem("sistema-tickets.locale", "pt-BR"));
  await page.goto(`${base}/account/security`);
  await page.getByRole("heading", { name: "Segurança", level: 1 }).waitFor();
  await audit("account-security-pt");

  await page.goto(`${base}/dashboard`);
  await page.getByRole("heading", { name: "Painel", level: 1 }).waitFor();
  await audit("dashboard-pt");

  await page.goto(`${base}/admin/users`);
  await page.getByRole("heading", { name: "Usuários", level: 1 }).waitFor();
  await audit("admin-users-pt");

  await context.clearCookies();
  await page.goto(`${base}/login?lang=pt-BR`);
  await page.getByRole("heading", { name: "Entrar" }).waitFor();
  await audit("login-pt");
} finally {
  await browser.close();
}

if (failures > 0) {
  console.error(`\n${failures} accessibility violation(s) found.`);
  process.exit(1);
}

console.log("\nAll audited screens passed axe.");
