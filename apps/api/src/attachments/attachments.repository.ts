import { Injectable } from "@nestjs/common";
import type { AttachmentKind, Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";

// Everything but `data`: lists must not load the files themselves.
const attachmentFields = {
  id: true,
  kind: true,
  fileName: true,
  contentType: true,
  sizeBytes: true,
  createdAt: true,
} satisfies Prisma.AttachmentSelect;

export type AttachmentRow = Prisma.AttachmentGetPayload<{ select: typeof attachmentFields }>;
export type AttachmentFileRow = Pick<AttachmentRow, "fileName" | "contentType"> & { data: Uint8Array };

export interface AttachmentData {
  kind: AttachmentKind;
  fileName: string;
  contentType: string;
  data: Buffer;
}

/** The only place in the attachments module that touches Prisma directly. */
@Injectable()
export class AttachmentsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Scoped by userId; soft-deleted applications are filtered by the extension. */
  findApplicationForUser(applicationId: string, userId: string): Promise<{ id: string } | null> {
    return this.prisma.client.application.findFirst({ where: { id: applicationId, userId }, select: { id: true } });
  }

  findManyByApplicationId(applicationId: string): Promise<AttachmentRow[]> {
    return this.prisma.client.attachment.findMany({
      where: { applicationId },
      orderBy: { createdAt: "desc" },
      select: attachmentFields,
    });
  }

  countByApplicationId(applicationId: string): Promise<number> {
    return this.prisma.client.attachment.count({ where: { applicationId } });
  }

  /** Bare applicationId: ownership is the caller's job. */
  findByIdForApplication(id: string, applicationId: string): Promise<AttachmentRow | null> {
    return this.prisma.client.attachment.findFirst({ where: { id, applicationId }, select: attachmentFields });
  }

  /** Bare applicationId: ownership is the caller's job. */
  findFileForApplication(id: string, applicationId: string): Promise<AttachmentFileRow | null> {
    return this.prisma.client.attachment.findFirst({
      where: { id, applicationId },
      select: { fileName: true, contentType: true, data: true },
    });
  }

  create(applicationId: string, data: AttachmentData): Promise<AttachmentRow> {
    return this.prisma.client.attachment.create({
      // Prisma's Bytes wants an ArrayBuffer-backed Uint8Array; a Buffer may sit on a shared pool.
      data: { applicationId, ...data, data: new Uint8Array(data.data), sizeBytes: data.data.length },
      select: attachmentFields,
    });
  }

  /** Soft delete through the extension's `delete` override. */
  async delete(id: string): Promise<void> {
    await this.prisma.client.attachment.delete({ where: { id } });
  }
}
