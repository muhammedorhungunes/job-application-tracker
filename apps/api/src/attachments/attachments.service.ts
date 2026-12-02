import { BadRequestException, Injectable, NotFoundException, PayloadTooLargeException } from "@nestjs/common";
import {
  ATTACHMENT_MAX_BYTES,
  ATTACHMENT_MAX_PER_APPLICATION,
  type Attachment,
  type CreateAttachmentInput,
} from "@job-tracker/types";
import { detectContentType, sanitizeFileName } from "./attachment-file";
import { AttachmentsRepository, type AttachmentRow } from "./attachments.repository";

export interface UploadedFileData {
  originalName: string;
  buffer: Buffer;
}

export interface AttachmentDownload {
  fileName: string;
  contentType: string;
  data: Buffer;
}

@Injectable()
export class AttachmentsService {
  constructor(private readonly attachmentsRepository: AttachmentsRepository) {}

  /** Newest first: the latest CV version is usually the one you're after. */
  async list(userId: string, applicationId: string): Promise<Attachment[]> {
    await this.assertApplicationOwned(userId, applicationId);
    const rows = await this.attachmentsRepository.findManyByApplicationId(applicationId);
    return rows.map(toAttachment);
  }

  async create(
    userId: string,
    applicationId: string,
    input: CreateAttachmentInput,
    file: UploadedFileData,
  ): Promise<Attachment> {
    await this.assertApplicationOwned(userId, applicationId);

    // Multer already enforces this; checked again so the service holds the rule on its own.
    if (file.buffer.length > ATTACHMENT_MAX_BYTES) {
      throw new PayloadTooLargeException("File is larger than 5 MB");
    }
    const fileName = sanitizeFileName(file.originalName);
    const contentType = detectContentType(fileName, file.buffer);
    if (!contentType) {
      throw new BadRequestException("Only PDF, DOCX, TXT, PNG and JPEG files are allowed");
    }
    const count = await this.attachmentsRepository.countByApplicationId(applicationId);
    if (count >= ATTACHMENT_MAX_PER_APPLICATION) {
      throw new BadRequestException(`An application can have at most ${ATTACHMENT_MAX_PER_APPLICATION} attachments`);
    }

    const row = await this.attachmentsRepository.create(applicationId, {
      kind: input.kind,
      fileName,
      contentType,
      data: file.buffer,
    });
    return toAttachment(row);
  }

  async download(userId: string, applicationId: string, attachmentId: string): Promise<AttachmentDownload> {
    await this.assertApplicationOwned(userId, applicationId);
    const file = await this.attachmentsRepository.findFileForApplication(attachmentId, applicationId);
    if (!file) {
      throw new NotFoundException("Attachment not found");
    }
    return { fileName: file.fileName, contentType: file.contentType, data: Buffer.from(file.data) };
  }

  async delete(userId: string, applicationId: string, attachmentId: string): Promise<void> {
    await this.assertApplicationOwned(userId, applicationId);
    const attachment = await this.attachmentsRepository.findByIdForApplication(attachmentId, applicationId);
    if (!attachment) {
      throw new NotFoundException("Attachment not found");
    }
    await this.attachmentsRepository.delete(attachmentId);
  }

  private async assertApplicationOwned(userId: string, applicationId: string): Promise<void> {
    const application = await this.attachmentsRepository.findApplicationForUser(applicationId, userId);
    if (!application) {
      // Same response for "doesn't exist" and "not yours", like ApplicationsService.
      throw new NotFoundException("Application not found");
    }
  }
}

function toAttachment(row: AttachmentRow): Attachment {
  return {
    id: row.id,
    kind: row.kind,
    fileName: row.fileName,
    contentType: row.contentType,
    sizeBytes: row.sizeBytes,
    createdAt: row.createdAt.toISOString(),
  };
}
