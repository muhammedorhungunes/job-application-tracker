/**
 * Pure helpers for uploaded files: which types are accepted, and how the
 * name is cleaned up. The browser's MIME type is never trusted; the file's
 * extension picks the expected type and its first bytes must match it, so a
 * renamed executable or HTML page is rejected.
 */

interface FileType {
  contentType: string;
  matches: (data: Buffer) => boolean;
}

const startsWith =
  (...signature: number[]) =>
  (data: Buffer): boolean =>
    data.length >= signature.length && signature.every((byte, index) => data[index] === byte);

const PDF: FileType = { contentType: "application/pdf", matches: startsWith(0x25, 0x50, 0x44, 0x46, 0x2d) }; // %PDF-
const PNG: FileType = {
  contentType: "image/png",
  matches: startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
};
const JPEG: FileType = { contentType: "image/jpeg", matches: startsWith(0xff, 0xd8, 0xff) };
// A .docx is a ZIP archive; checking the ZIP header is as far as we go without unzipping.
const DOCX: FileType = {
  contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  matches: startsWith(0x50, 0x4b, 0x03, 0x04),
};
const TXT: FileType = { contentType: "text/plain; charset=utf-8", matches: isUtf8Text };

const TYPES_BY_EXTENSION: Record<string, FileType> = {
  pdf: PDF,
  png: PNG,
  jpg: JPEG,
  jpeg: JPEG,
  docx: DOCX,
  txt: TXT,
};

function isUtf8Text(data: Buffer): boolean {
  if (data.includes(0)) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(data);
    return true;
  } catch {
    return false;
  }
}

/** The content type to store, or null when the file isn't an accepted type or its bytes don't match its extension. */
export function detectContentType(fileName: string, data: Buffer): string | null {
  const extension = fileName.includes(".") ? fileName.slice(fileName.lastIndexOf(".") + 1).toLowerCase() : "";
  const type = TYPES_BY_EXTENSION[extension];
  if (!type || data.length === 0 || !type.matches(data)) return null;
  return type.contentType;
}

const MAX_FILE_NAME_LENGTH = 255;

/** Drops any path and control characters, and shortens long names while keeping the extension. */
export function sanitizeFileName(raw: string): string {
  const base = raw.split(/[/\\]/).pop() ?? "";
  // eslint-disable-next-line no-control-regex
  const cleaned = base.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  if (cleaned === "" || /^\.+$/.test(cleaned)) return "file";
  if (cleaned.length <= MAX_FILE_NAME_LENGTH) return cleaned;

  const dot = cleaned.lastIndexOf(".");
  const extension = dot > 0 && cleaned.length - dot <= 10 ? cleaned.slice(dot) : "";
  return cleaned.slice(0, MAX_FILE_NAME_LENGTH - extension.length) + extension;
}

/**
 * Always `attachment`, so the browser downloads instead of rendering the file
 * on our origin. `filename` is an ASCII fallback; `filename*` carries the
 * real name (RFC 6266 / 5987).
 */
export function contentDisposition(fileName: string): string {
  const ascii = fileName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  const encoded = encodeURIComponent(fileName).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}
