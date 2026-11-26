import { describe, expect, it } from "vitest";
import {
  contentDisposition,
  detectAttachment,
  sanitizeOriginalName,
} from "../../src/domain/attachment.js";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=",
  "base64",
);
const PDF = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF");

describe("attachment validation", () => {
  it("accepts PDF, images, Office zip containers and UTF-8 text", () => {
    expect(detectAttachment("note.pdf", PDF)).toBe("application/pdf");
    expect(detectAttachment("print.png", PNG)).toBe("image/png");
    expect(detectAttachment("photo.jpg", Buffer.from([0xff, 0xd8, 0xff, 0x00]))).toBe(
      "image/jpeg",
    );
    expect(detectAttachment("document.docx", Buffer.from("PK\x03\x04"))).toBe(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    expect(detectAttachment("notes.txt", Buffer.from("hello world"))).toBe("text/plain");
    expect(detectAttachment("data.csv", Buffer.from("a,b\n1,2"))).toBe("text/csv");
  });

  it("rejects SVG, executable content and mismatched signatures", () => {
    expect(detectAttachment("logo.svg", Buffer.from("<svg></svg>"))).toBeNull();
    expect(detectAttachment("run.exe", Buffer.from("MZ"))).toBeNull();
    expect(detectAttachment("fake.pdf", Buffer.from("not a pdf"))).toBeNull();
    expect(detectAttachment("fake.png", Buffer.from("not a png"))).toBeNull();
    expect(detectAttachment("binary.txt", Buffer.from([0x00, 0x01]))).toBeNull();
  });

  it("sanitizes display names and builds a safe content disposition", () => {
    expect(sanitizeOriginalName("../../evil\nname.txt")).toBe("evilname.txt");
    expect(sanitizeOriginalName("   ")).toBe("attachment");
    expect(contentDisposition('report "final".pdf')).toContain('filename="report _final_.pdf"');
    expect(contentDisposition("relatório.pdf")).toContain(
      "filename*=UTF-8''relat%C3%B3rio.pdf",
    );
  });
});
