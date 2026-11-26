import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    env: {
      NODE_ENV: "test",
      LOG_LEVEL: "silent",
      DATABASE_URL: "postgresql://tickets:tickets@localhost:5439/tickets_test?schema=public",
      JWT_SECRET: "test-secret-for-sistema-tickets-integration-0123456789",
      JWT_EXPIRES_IN: "15m",
      REFRESH_TOKEN_DAYS: "7",
      CORS_ORIGINS: "http://localhost:5173",
      UPLOAD_DIR: "test-uploads",
      APP_BASE_URL: "http://localhost:5173",
      SETTINGS_ENCRYPTION_KEY: "test-settings-encryption-key-0123456789",
    },
    globalSetup: ["./tests/global-setup.ts"],
    fileParallelism: false,
  },
});
