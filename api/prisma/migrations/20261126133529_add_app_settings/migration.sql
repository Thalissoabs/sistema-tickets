-- CreateTable
CREATE TABLE "app_settings" (
    "id" INTEGER NOT NULL,
    "company_name" TEXT NOT NULL DEFAULT 'SistemaTickets',
    "logo_file_name" TEXT,
    "logo_mime" TEXT,
    "logo_updated_at" TIMESTAMP(3),
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "app_settings_pkey" PRIMARY KEY ("id")
);
