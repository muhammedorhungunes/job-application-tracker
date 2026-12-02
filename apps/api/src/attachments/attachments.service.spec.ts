import { BadRequestException, NotFoundException, PayloadTooLargeException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { ATTACHMENT_MAX_BYTES, ATTACHMENT_MAX_PER_APPLICATION } from "@job-tracker/types";
import { AttachmentsRepository, type AttachmentRow } from "./attachments.repository";
import { AttachmentsService } from "./attachments.service";

describe("AttachmentsService", () => {
  let service: AttachmentsService;
  let repository: jest.Mocked<AttachmentsRepository>;

  const pdf = Buffer.from("%PDF-1.7\nhello");
  const row: AttachmentRow = {
    id: "att-1",
    kind: "CV",
    fileName: "cv.pdf",
    contentType: "application/pdf",
    sizeBytes: pdf.length,
    createdAt: new Date("2026-12-02T10:00:00.000Z"),
  };

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      providers: [
        AttachmentsService,
        {
          provide: AttachmentsRepository,
          useValue: {
            findApplicationForUser: jest.fn(),
            findManyByApplicationId: jest.fn(),
            countByApplicationId: jest.fn(),
            findByIdForApplication: jest.fn(),
            findFileForApplication: jest.fn(),
            create: jest.fn(),
            delete: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get(AttachmentsService);
    repository = module.get(AttachmentsRepository);
  });

  afterEach(() => jest.clearAllMocks());

  describe("list", () => {
    it("returns metadata with ISO dates", async () => {
      repository.findApplicationForUser.mockResolvedValue({ id: "app-1" });
      repository.findManyByApplicationId.mockResolvedValue([row]);

      const result = await service.list("user-1", "app-1");

      expect(repository.findApplicationForUser).toHaveBeenCalledWith("app-1", "user-1");
      expect(result).toEqual([
        {
          id: "att-1",
          kind: "CV",
          fileName: "cv.pdf",
          contentType: "application/pdf",
          sizeBytes: pdf.length,
          createdAt: "2026-12-02T10:00:00.000Z",
        },
      ]);
    });

    it("404s when the application isn't the user's", async () => {
      repository.findApplicationForUser.mockResolvedValue(null);

      await expect(service.list("user-1", "app-1")).rejects.toThrow(new NotFoundException("Application not found"));
      expect(repository.findManyByApplicationId).not.toHaveBeenCalled();
    });
  });

  describe("create", () => {
    beforeEach(() => {
      repository.findApplicationForUser.mockResolvedValue({ id: "app-1" });
      repository.countByApplicationId.mockResolvedValue(0);
      repository.create.mockResolvedValue(row);
    });

    it("stores the cleaned name and the type detected from the bytes", async () => {
      await service.create("user-1", "app-1", { kind: "CV" }, { originalName: "../cv.pdf", buffer: pdf });

      expect(repository.create).toHaveBeenCalledWith("app-1", {
        kind: "CV",
        fileName: "cv.pdf",
        contentType: "application/pdf",
        data: pdf,
      });
    });

    it("rejects a file whose bytes don't match an accepted type", async () => {
      await expect(
        service.create("user-1", "app-1", { kind: "OTHER" }, { originalName: "virus.pdf", buffer: Buffer.from("MZ") }),
      ).rejects.toThrow(BadRequestException);
      expect(repository.create).not.toHaveBeenCalled();
    });

    it("rejects a file over the size limit", async () => {
      const big = Buffer.concat([pdf, Buffer.alloc(ATTACHMENT_MAX_BYTES)]);

      await expect(
        service.create("user-1", "app-1", { kind: "CV" }, { originalName: "cv.pdf", buffer: big }),
      ).rejects.toThrow(PayloadTooLargeException);
      expect(repository.create).not.toHaveBeenCalled();
    });

    it("rejects an upload once the application has the maximum number of attachments", async () => {
      repository.countByApplicationId.mockResolvedValue(ATTACHMENT_MAX_PER_APPLICATION);

      await expect(
        service.create("user-1", "app-1", { kind: "CV" }, { originalName: "cv.pdf", buffer: pdf }),
      ).rejects.toThrow(BadRequestException);
      expect(repository.create).not.toHaveBeenCalled();
    });

    it("404s when the application isn't the user's", async () => {
      repository.findApplicationForUser.mockResolvedValue(null);

      await expect(
        service.create("user-1", "app-1", { kind: "CV" }, { originalName: "cv.pdf", buffer: pdf }),
      ).rejects.toThrow(NotFoundException);
      expect(repository.create).not.toHaveBeenCalled();
    });
  });

  describe("download", () => {
    it("returns the stored file", async () => {
      repository.findApplicationForUser.mockResolvedValue({ id: "app-1" });
      repository.findFileForApplication.mockResolvedValue({
        fileName: "cv.pdf",
        contentType: "application/pdf",
        data: new Uint8Array(pdf),
      });

      const result = await service.download("user-1", "app-1", "att-1");

      expect(repository.findFileForApplication).toHaveBeenCalledWith("att-1", "app-1");
      expect(result.fileName).toBe("cv.pdf");
      expect(result.contentType).toBe("application/pdf");
      expect(result.data.equals(pdf)).toBe(true);
    });

    it("404s when the attachment isn't on this application", async () => {
      repository.findApplicationForUser.mockResolvedValue({ id: "app-1" });
      repository.findFileForApplication.mockResolvedValue(null);

      await expect(service.download("user-1", "app-1", "att-1")).rejects.toThrow(
        new NotFoundException("Attachment not found"),
      );
    });
  });

  describe("delete", () => {
    it("deletes an owned attachment", async () => {
      repository.findApplicationForUser.mockResolvedValue({ id: "app-1" });
      repository.findByIdForApplication.mockResolvedValue(row);

      await service.delete("user-1", "app-1", "att-1");

      expect(repository.delete).toHaveBeenCalledWith("att-1");
    });

    it("404s when the attachment isn't on this application", async () => {
      repository.findApplicationForUser.mockResolvedValue({ id: "app-1" });
      repository.findByIdForApplication.mockResolvedValue(null);

      await expect(service.delete("user-1", "app-1", "att-1")).rejects.toThrow(NotFoundException);
      expect(repository.delete).not.toHaveBeenCalled();
    });
  });
});
