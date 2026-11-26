import { createApp } from "./http/app.js";
import { config } from "./infra/config.js";
import { logger } from "./infra/logger.js";
import { prisma } from "./infra/db.js";
import { startEmailWorker, stopEmailWorker } from "./application/email-service.js";

const app = createApp();
const server = app.listen(config.port, () => {
  logger.info({ port: config.port, env: config.env }, "SistemaTickets API started");
  startEmailWorker();
});

async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, "Shutting down");
  stopEmailWorker();
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
