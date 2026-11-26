import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { chromium } from "playwright";

const require = createRequire(import.meta.url);
const axePath = require.resolve("axe-core/axe.min.js");
const reportPath = path.resolve(process.env.REPORT_PATH ?? "../docs/relatorio-tecnico.html");
const reportUrl = pathToFileURL(reportPath).href;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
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
  await page.goto(reportUrl);
  await page.waitForLoadState("load");
  await audit("report-desktop");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await page.waitForLoadState("load");
  await audit("report-mobile");
} finally {
  await browser.close();
}

if (failures > 0) process.exitCode = 1;
