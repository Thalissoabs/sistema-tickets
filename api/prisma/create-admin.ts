import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { passwordIssues } from "../src/domain/password.js";
import { hashPassword } from "../src/infra/security/passwords.js";

const prisma = new PrismaClient();

const email = (process.env.ADMIN_EMAIL ?? "").trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD ?? "";
const name = (process.env.ADMIN_NAME ?? "Administrator").trim();

if (!email || !password) {
  process.stderr.write("ADMIN_EMAIL and ADMIN_PASSWORD are required.\n");
  process.exit(1);
}

const issues = passwordIssues(password);
if (issues.length > 0) {
  process.stderr.write(`ADMIN_PASSWORD needs ${issues.join(", ")}.\n`);
  process.exit(1);
}

async function main(): Promise<void> {
  const passwordHash = await hashPassword(password);
  const user = await prisma.user.upsert({
    where: { email },
    update: { name, role: "ADMIN", isActive: true, passwordHash },
    create: { email, name, role: "ADMIN", isActive: true, passwordHash },
    select: { email: true, name: true },
  });
  process.stdout.write(`Admin ready: ${user.name} <${user.email}>\n`);
}

main()
  .catch((error) => {
    process.stderr.write(`Could not create the admin: ${String(error)}\n`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
