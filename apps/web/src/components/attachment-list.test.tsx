import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Attachment } from "@job-tracker/types";
import { AttachmentList } from "./attachment-list";

function attachment(overrides: Partial<Attachment>): Attachment {
  return {
    id: "att-1",
    kind: "CV",
    fileName: "cv.pdf",
    contentType: "application/pdf",
    sizeBytes: 2048,
    createdAt: "2026-12-02T10:00:00.000Z",
    ...overrides,
  };
}

const props = {
  uploadAction: vi.fn(),
  deleteAction: () => vi.fn(),
  downloadHref: (id: string) => `/download/${id}`,
};

describe("AttachmentList", () => {
  it("lists each file with a download link, kind, size and date", () => {
    render(
      <AttachmentList
        attachments={[
          attachment({ id: "a", fileName: "Cover letter Acme.docx", kind: "COVER_LETTER", sizeBytes: 1.5 * 1024 * 1024 }),
          attachment({ id: "b" }),
        ]}
        {...props}
      />,
    );

    const items = within(screen.getByRole("list", { name: "Attachments" })).getAllByRole("listitem");
    expect(items).toHaveLength(2);

    const first = within(items[0]!);
    expect(first.getByRole("link", { name: "Cover letter Acme.docx" })).toHaveAttribute("href", "/download/a");
    expect(first.getByText("Cover letter · 1.5 MB · Added Dec 2, 2026")).toBeInTheDocument();
    expect(first.getByRole("button", { name: "Remove" })).toBeInTheDocument();

    expect(within(items[1]!).getByText("CV · 2 KB · Added Dec 2, 2026")).toBeInTheDocument();
  });

  it("shows an empty state and the upload form", () => {
    render(<AttachmentList attachments={[]} {...props} />);

    expect(screen.getByText("No attachments yet.")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Attachments" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("File")).toHaveAttribute("accept", ".pdf,.docx,.txt,.png,.jpg,.jpeg");
    expect(screen.getByLabelText("Type")).toHaveValue("CV");
    expect(screen.getByRole("button", { name: "Upload" })).toBeInTheDocument();
  });
});
