export interface DetectedImage {
  mime: "image/png" | "image/jpeg" | "image/webp";
  extension: "png" | "jpg" | "webp";
}

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * Detects the image type from magic bytes. The Content-Type sent by the client
 * is not trusted, and SVG is deliberately not accepted (it can carry scripts).
 */
export function detectImage(buffer: Buffer): DetectedImage | null {
  if (buffer.length >= PNG.length && buffer.subarray(0, PNG.length).equals(PNG)) {
    return { mime: "image/png", extension: "png" };
  }

  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: "image/jpeg", extension: "jpg" };
  }

  if (
    buffer.length >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    return { mime: "image/webp", extension: "webp" };
  }

  return null;
}
