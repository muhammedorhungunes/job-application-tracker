import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, UseGuards } from "@nestjs/common";
import {
  CreateTagInputSchema,
  UpdateTagInputSchema,
  type CreateTagInput,
  type Tag,
  type TagWithCount,
  type UpdateTagInput,
} from "@job-tracker/types";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { AccessTokenGuard } from "../auth/guards/access-token.guard";
import type { AccessTokenPayload } from "../auth/auth.types";
import { TagsService } from "./tags.service";

// Pipes are bound to @Body() rather than the method — see ApplicationsController.create.
@Controller("tags")
@UseGuards(AccessTokenGuard)
export class TagsController {
  constructor(private readonly tagsService: TagsService) {}

  @Get()
  async list(@CurrentUser() user: AccessTokenPayload): Promise<TagWithCount[]> {
    return this.tagsService.list(user.sub);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Body(new ZodValidationPipe(CreateTagInputSchema)) body: CreateTagInput,
    @CurrentUser() user: AccessTokenPayload,
  ): Promise<Tag> {
    return this.tagsService.create(user.sub, body);
  }

  @Patch(":tagId")
  async update(
    @Param("tagId") tagId: string,
    @Body(new ZodValidationPipe(UpdateTagInputSchema)) body: UpdateTagInput,
    @CurrentUser() user: AccessTokenPayload,
  ): Promise<Tag> {
    return this.tagsService.update(user.sub, tagId, body);
  }

  @Delete(":tagId")
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(@Param("tagId") tagId: string, @CurrentUser() user: AccessTokenPayload): Promise<void> {
    await this.tagsService.delete(user.sub, tagId);
  }
}
