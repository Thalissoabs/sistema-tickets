import { execSync } from "node:child_process";

const TEST_DATABASE_URL =
  "postgresql://tickets:tickets@localhost:5439/tickets_test?schema=public";

export default function setup(): void {
  execSync("npx prisma migrate deploy", {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
  });
}
