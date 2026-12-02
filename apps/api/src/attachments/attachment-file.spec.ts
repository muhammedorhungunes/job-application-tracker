import { contentDisposition, detectContentType, sanitizeFileName } from "./attachment-file";

const pdf = Buffer.from("%PDF-1.7\n...");
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00]);
const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14]);

describe("detectContentType", () => {
  it("accepts files whose bytes match their extension", () => {
    expect(detectContentType("cv.pdf", pdf)).toBe("application/pdf");
    expect(detectContentType("photo.PNG", png)).toBe("image/png");
    expect(detectContentType("scan.jpg", jpeg)).toBe("image/jpeg");
    expect(detectContentType("scan.jpeg", jpeg)).toBe("image/jpeg");
    expect(detectContentType("letter.docx", zip)).toBe(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    expect(detectContentType("notes.txt", Buffer.from("Grüße, Jane"))).toBe("text/plain; charset=utf-8");
  });

  it("rejects bytes that don't match the extension", () => {
    expect(detectContentType("cv.pdf", Buffer.from("MZ\x90\x00"))).toBeNull();
    expect(detectContentType("cv.pdf", png)).toBeNull();
    expect(detectContentType("notes.txt", Buffer.from([0x41, 0x00, 0x42]))).toBeNull();
    expect(detectContentType("notes.txt", Buffer.from([0xc3, 0x28]))).toBeNull();
  });

  it("rejects other extensions, no extension and empty files", () => {
    expect(detectContentType("page.html", Buffer.from("<html>"))).toBeNull();
    expect(detectContentType("archive.zip", zip)).toBeNull();
    expect(detectContentType("README", Buffer.from("text"))).toBeNull();
    expect(detectContentType("empty.txt", Buffer.alloc(0))).toBeNull();
  });
});

describe("sanitizeFileName", () => {
  it("keeps a normal name", () => {
    expect(sanitizeFileName("Lebenslauf Müller.pdf")).toBe("Lebenslauf Müller.pdf");
  });

  it("drops paths and control characters", () => {
    expect(sanitizeFileName("C:\\Users\\me\\cv.pdf")).toBe("cv.pdf");
    expect(sanitizeFileName("../../etc/cv.pdf")).toBe("cv.pdf");
    expect(sanitizeFileName("cv\r\n.pdf")).toBe("cv.pdf");
  });

  it("falls back to 'file' for empty or dot-only names", () => {
    expect(sanitizeFileName("")).toBe("file");
    expect(sanitizeFileName("..")).toBe("file");
  });

  it("shortens long names but keeps the extension", () => {
    const result = sanitizeFileName(`${"a".repeat(300)}.pdf`);
    expect(result).toHaveLength(255);
    expect(result.endsWith(".pdf")).toBe(true);
  });
});

describe("contentDisposition", () => {
  it("is always an attachment with an ASCII fallback and the UTF-8 name", () => {
    expect(contentDisposition('Müller "CV".pdf')).toBe(
      `attachment; filename="M_ller _CV_.pdf"; filename*=UTF-8''M%C3%BCller%20%22CV%22.pdf`,
    );
  });
});
