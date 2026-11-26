import { randomBytes } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { prisma } from "../infra/db.js";
import { config } from "../infra/config.js";
import { UnprocessableError } from "../http/errors.js";
import { detectImage } from "../domain/image.js";

export const DEFAULT_COMPANY_NAME = "SistemaTickets";
const SETTINGS_ID = 1;

export interface Branding {
  companyName: string;
  logoUrl: string | null;
  logoMime: string | null;
}

interface SettingsRow {
  companyName: string;
  logoFileName: string | null;
  logoMime: string | null;
  logoUpdatedAt: Date | null;
}

function toBranding(settings: SettingsRow): Branding {
  return {
    companyName: settings.companyName,
    logoUrl: settings.logoFileName
      ? `/branding/logo?v=${settings.logoUpdatedAt?.getTime() ?? 0}`
      : null,
    logoMime: settings.logoMime,
  };
}

async function ensureSettings(): Promise<SettingsRow> {
  return prisma.appSettings.upsert({
    where: { id: SETTINGS_ID },
    update: {},
    create: { id: SETTINGS_ID, companyName: DEFAULT_COMPANY_NAME },
    select: { companyName: true, logoFileName: true, logoMime: true, logoUpdatedAt: true },
  });
}

/**
 * Returns public branding, creating the singleton settings row when needed.
 */
export async function getBranding(): Promise<Branding> {
  return toBranding(await ensureSettings());
}

/**
 * Replaces the logo atomically from the API perspective and removes the previous file on success.
 */
export async function updateBranding(input: {
  companyName?: string | undefined;
  logo?: Buffer | undefined;
}): Promise<Branding> {
  const current = await ensureSettings();
  let logoFields: {
    logoFileName: string;
    logoMime: string;
    logoUpdatedAt: Date;
  } | null = null;

  if (input.logo) {
    const detected = detectImage(input.logo);
    if (!detected) {
      throw new UnprocessableError("Logo must be a PNG, JPEG or WebP image");
    }

    await mkdir(config.uploadDir, { recursive: true });
    const fileName = `logo-${Date.now()}-${randomBytes(6).toString("hex")}.${detected.extension}`;
    await writeFile(path.join(config.uploadDir, fileName), input.logo);
    logoFields = {
      logoFileName: fileName,
      logoMime: detected.mime,
      logoUpdatedAt: new Date(),
    };
  }

  try {
    const updated = await prisma.appSettings.update({
      where: { id: SETTINGS_ID },
      data: {
        ...(input.companyName !== undefined ? { companyName: input.companyName } : {}),
        ...(logoFields ?? {}),
      },
      select: { companyName: true, logoFileName: true, logoMime: true, logoUpdatedAt: true },
    });

    if (logoFields && current.logoFileName && current.logoFileName !== logoFields.logoFileName) {
      await unlink(path.join(config.uploadDir, path.basename(current.logoFileName))).catch(() => {});
    }

    return toBranding(updated);
  } catch (error) {
    if (logoFields) {
      await unlink(path.join(config.uploadDir, path.basename(logoFields.logoFileName))).catch(() => {});
    }
    throw error;
  }
}

/**
 * Clears logo metadata and best-effort deletes the stored file.
 */
export async function removeLogo(): Promise<Branding> {
  const current = await ensureSettings();
  const updated = await prisma.appSettings.update({
    where: { id: SETTINGS_ID },
    data: { logoFileName: null, logoMime: null, logoUpdatedAt: null },
    select: { companyName: true, logoFileName: true, logoMime: true, logoUpdatedAt: true },
  });

  if (current.logoFileName) {
    await unlink(path.join(config.uploadDir, path.basename(current.logoFileName))).catch(() => {});
  }

  return toBranding(updated);
}

/**
 * Reads the current logo through a basename guard; a missing file behaves like no logo.
 */
export async function readLogo(): Promise<{ buffer: Buffer; mime: string } | null> {
  const settings = await ensureSettings();
  if (!settings.logoFileName) return null;

  try {
    const buffer = await readFile(
      path.join(config.uploadDir, path.basename(settings.logoFileName)),
    );
    return { buffer, mime: settings.logoMime ?? "application/octet-stream" };
  } catch {
    return null;
  }
}
