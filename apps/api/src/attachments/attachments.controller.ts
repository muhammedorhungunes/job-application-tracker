import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Response } from "express";
import {
  ATTACHMENT_MAX_BYTES,
  CreateAttachmentInputSchema,
  type Attachment,
  type CreateAttachmentInput,
} from "@job-tracker/types";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { AccessTokenGuard } from "../auth/guards/access-token.guard";
import type { AccessTokenPayload } from "../auth/auth.types";
import { contentDisposition } from "./attachment-file";
import { AttachmentsService } from "./attachments.service";

/** The parts of Multer's file object we use (avoids adding @types/multer). */
interface MulterFile {
  originalname: string;
  buffer: Buffer;
}

// Pipes are bound to @Body() rather than the method — see ApplicationsController.create.
@Controller("applications/:applicationId/attachments")
@UseGuards(AccessTokenGuard)
export class AttachmentsController {
  constructor(private readonly attachmentsService: AttachmentsService) {}

  @Get()
  async list(
    @Param("applicationId") applicationId: string,
    @CurrentUser() user: AccessTokenPayload,
  ): Promise<Attachment[]> {
    return this.attachmentsService.list(user.sub, applicationId);
  }

  /** multipart/form-data with `file` and `kind`. Too large → 413 (Multer's LIMIT_FILE_SIZE). */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FileInterceptor("file", {
      limits: { fileSize: ATTACHMENT_MAX_BYTES, files: 1, fields: 5 },
      // Multer reads file names as latin1 by default, which garbles "Lebenslauf_Müller.pdf".
      defParamCharset: "utf8",
    }),
  )
  async create(
    @Param("applicationId") applicationId: string,
    @Body(new ZodValidationPipe(CreateAttachmentInputSchema)) body: CreateAttachmentInput,
    @UploadedFile() file: MulterFile | undefined,
    @CurrentUser() user: AccessTokenPayload,
  ): Promise<Attachment> {
    if (!file) {
      throw new BadRequestException("A file is required");
    }
    return this.attachmentsService.create(user.sub, applicationId, body, {
      originalName: file.originalname,
      buffer: file.buffer,
    });
  }

  @Get(":attachmentId/download")
  async download(
    @Param("applicationId") applicationId: string,
    @Param("attachmentId") attachmentId: string,
    @CurrentUser() user: AccessTokenPayload,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const file = await this.attachmentsService.download(user.sub, applicationId, attachmentId);
    res.set({
      "Content-Type": file.contentType,
      "Content-Disposition": contentDisposition(file.fileName),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    });
    return new StreamableFile(file.data);
  }

  @Delete(":attachmentId")
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(
    @Param("applicationId") applicationId: string,
    @Param("attachmentId") attachmentId: string,
    @CurrentUser() user: AccessTokenPayload,
  ): Promise<void> {
    await this.attachmentsService.delete(user.sub, applicationId, attachmentId);
  }
}
