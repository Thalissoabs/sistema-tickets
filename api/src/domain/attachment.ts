import path from "node:path";

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const MAX_ATTACHMENTS_PER_TICKET = 5;
export const MAX_FILES_PER_REQUEST = 5;

export const ALLOWED_ATTACHMENT_EXTENSIONS = [
  ".pdf",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".docx",
  ".xlsx",
  ".pptx",
  ".txt",
  ".csv",
] as const;

const MIME_BY_EXTENSION: Record<string, string> = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".txt": "text/plain",
  ".csv": "text/csv",
};

const ZIP_SIGNATURES = [Buffer.from("PK\x03\x04"), Buffer.from("PK\x05\x06"), Buffer.from("PK\x07\x08")];

function startsWith(buffer: Buffer, signature: Buffer): boolean {
  return buffer.length >= signature.length && buffer.subarray(0, signature.length).equals(signature);
}

function looksLikeUtf8(buffer: Buffer): boolean {
  if (buffer.includes(0)) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    return true;
  } catch {
    return false;
  }
}

/**
 * Strips directories and control characters, then caps the name used for display and headers.
 */
export function sanitizeOriginalName(name: string): string {
  const base = path
    .basename(name)
    .split("")
    .filter((character) => {
      const code = character.codePointAt(0) ?? 0;
      return code >= 0x20 && code !== 0x7f;
    })
    .join("")
    .trim();
  return (base || "attachment").slice(0, 180);
}

/**
 * Returns the canonical MIME type for an allowed attachment, or null. The
 * extension is only a claim: the bytes decide whether the file is accepted.
 */
export function detectAttachment(fileName: string, buffer: Buffer): string | null {
  const extension = path.extname(fileName).toLowerCase();
  const expected = MIME_BY_EXTENSION[extension];
  if (!expected || buffer.length === 0) return null;

  if (extension === ".pdf") return startsWith(buffer, Buffer.from("%PDF-")) ? expected : null;

  if (extension === ".png") {
    return startsWith(buffer, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
      ? expected
      : null;
  }

  if (extension === ".jpg" || extension === ".jpeg") {
    return startsWith(buffer, Buffer.from([0xff, 0xd8, 0xff])) ? expected : null;
  }

  if (extension === ".webp") {
    return buffer.length >= 12 &&
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP"
      ? expected
      : null;
  }

  if (extension === ".docx" || extension === ".xlsx" || extension === ".pptx") {
    return ZIP_SIGNATURES.some((signature) => startsWith(buffer, signature)) ? expected : null;
  }

  if (extension === ".txt" || extension === ".csv") {
    return looksLikeUtf8(buffer) ? expected : null;
  }

  return null;
}

/**
 * Builds a safe ASCII fallback plus the RFC 5987 UTF-8 filename.
 */
export function contentDisposition(fileName: string): string {
  const fallback = fileName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}
