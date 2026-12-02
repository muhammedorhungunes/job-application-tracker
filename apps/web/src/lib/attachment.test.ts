import { describe, expect, it } from "vitest";
import { ATTACHMENT_MAX_BYTES } from "@job-tracker/types";
import { attachmentDownloadHref, formatFileSize, parseUploadAttachmentForm, uploadErrorMessage } from "./attachment";

function form(kind: string, file?: File): FormData {
  const formData = new FormData();
  formData.set("kind", kind);
  if (file) formData.set("file", file);
  return formData;
}

describe("parseUploadAttachmentForm", () => {
  it("accepts a kind and a non-empty file", () => {
    const parsed = parseUploadAttachmentForm(form("CV", new File(["%PDF-"], "cv.pdf")));
    expect(parsed.success).toBe(true);
    expect(parsed.data?.kind).toBe("CV");
    expect(parsed.data?.file.name).toBe("cv.pdf");
  });

  it("asks for a file when none or an empty one is sent", () => {
    for (const formData of [form("CV"), form("CV", new File([], ""))]) {
      const parsed = parseUploadAttachmentForm(formData);
      expect(parsed.error?.flatten().fieldErrors.file).toEqual(["Choose a file"]);
    }
  });

  it("rejects files over 5 MB and unknown kinds", () => {
    const big = parseUploadAttachmentForm(form("CV", new File([new Uint8Array(ATTACHMENT_MAX_BYTES + 1)], "big.pdf")));
    expect(big.error?.flatten().fieldErrors.file).toEqual(["File is larger than 5 MB"]);

    const badKind = parseUploadAttachmentForm(form("PHOTO", new File(["x"], "a.txt")));
    expect(badKind.error?.flatten().fieldErrors.kind).toBeDefined();
  });
});

describe("uploadErrorMessage", () => {
  it("uses the API's message for 400s and a fixed one for 413", () => {
    expect(uploadErrorMessage(400, JSON.stringify({ message: "Only PDF files", statusCode: 400 }))).toBe("Only PDF files");
    expect(uploadErrorMessage(413, "")).toBe("File is larger than 5 MB");
  });

  it("falls back to a generic message", () => {
    expect(uploadErrorMessage(400, JSON.stringify({ message: { fieldErrors: {} } }))).toBe("Upload failed. Please try again.");
    expect(uploadErrorMessage(500, "oops")).toBe("Upload failed. Please try again.");
  });
});

describe("formatFileSize / attachmentDownloadHref", () => {
  it("formats sizes", () => {
    expect(formatFileSize(512)).toBe("512 B");
    expect(formatFileSize(2048)).toBe("2 KB");
    expect(formatFileSize(1.5 * 1024 * 1024)).toBe("1.5 MB");
  });

  it("encodes ids in the download link", () => {
    expect(attachmentDownloadHref("app 1", "att/1")).toBe("/applications/app%201/attachments/att%2F1/download");
  });
});
