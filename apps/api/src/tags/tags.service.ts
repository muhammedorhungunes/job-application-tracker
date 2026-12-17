import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import {
  MAX_TAGS_PER_USER,
  type CreateTagInput,
  type Tag,
  type TagWithCount,
  type UpdateTagInput,
} from "@job-tracker/types";
import { TagsRepository, type TagRow } from "./tags.repository";

@Injectable()
export class TagsService {
  constructor(private readonly tagsRepository: TagsRepository) {}

  /** Sorted by name, each with the number of its non-archived applications. */
  async list(userId: string): Promise<TagWithCount[]> {
    const rows = await this.tagsRepository.findManyByUserId(userId);
    return rows.map(({ _count, ...tag }) => ({ ...toTag(tag), applicationCount: _count.applications }));
  }

  async create(userId: string, input: CreateTagInput): Promise<Tag> {
    if ((await this.tagsRepository.countByUserId(userId)) >= MAX_TAGS_PER_USER) {
      throw new BadRequestException(`You can have at most ${MAX_TAGS_PER_USER} tags`);
    }
    await this.assertNameFree(userId, input.name);
    const row = await this.tagsRepository.create(userId, { name: input.name, color: input.color ?? "GRAY" });
    return toTag(row);
  }

  async update(userId: string, tagId: string, input: UpdateTagInput): Promise<Tag> {
    const existing = await this.getOwnedTag(userId, tagId);
    const data: Prisma.TagUpdateInput = {};
    if (input.name !== undefined) {
      // Changing only the case of its own name ("remote" -> "Remote") is fine.
      await this.assertNameFree(userId, input.name, existing.id);
      data.name = input.name;
    }
    if (input.color !== undefined) data.color = input.color;
    const row = await this.tagsRepository.update(tagId, data);
    return toTag(row);
  }

  async delete(userId: string, tagId: string): Promise<void> {
    await this.getOwnedTag(userId, tagId);
    await this.tagsRepository.delete(tagId);
  }

  private async getOwnedTag(userId: string, tagId: string): Promise<TagRow> {
    const tag = await this.tagsRepository.findByIdForUser(tagId, userId);
    if (!tag) {
      // Same response for "doesn't exist" and "not yours".
      throw new NotFoundException("Tag not found");
    }
    return tag;
  }

  /**
   * Names are unique per user ignoring case. Checked here rather than with a
   * constraint (see the Tag model), so two concurrent requests could still
   * both pass; acceptable for a single-user app.
   */
  private async assertNameFree(userId: string, name: string, exceptTagId?: string): Promise<void> {
    const clash = await this.tagsRepository.findByNameForUser(name, userId);
    if (clash && clash.id !== exceptTagId) {
      throw new ConflictException(`A tag named "${clash.name}" already exists`);
    }
  }
}

function toTag(row: TagRow): Tag {
  return { id: row.id, name: row.name, color: row.color };
}
