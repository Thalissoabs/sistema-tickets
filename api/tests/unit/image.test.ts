import { describe, expect, it } from "vitest";
import { detectImage } from "../../src/domain/image.js";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=",
  "base64",
);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.from([0, 0, 0, 0]), Buffer.from("WEBP")]);

describe("detectImage", () => {
  it("recognises PNG, JPEG and WebP by magic bytes", () => {
    expect(detectImage(PNG)).toEqual({ mime: "image/png", extension: "png" });
    expect(detectImage(JPEG)).toEqual({ mime: "image/jpeg", extension: "jpg" });
    expect(detectImage(WEBP)).toEqual({ mime: "image/webp", extension: "webp" });
  });

  it("rejects unknown content and SVG", () => {
    expect(detectImage(Buffer.from("not an image"))).toBeNull();
    expect(detectImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeNull();
  });
});
