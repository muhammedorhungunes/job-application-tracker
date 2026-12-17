import { Injectable } from "@nestjs/common";
import type { Prisma, TagColor } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";

const tagFields = { id: true, name: true, color: true } satisfies Prisma.TagSelect;

export type TagRow = Prisma.TagGetPayload<{ select: typeof tagFields }>;

const tagWithCountFields = {
  ...tagFields,
  // Relation counts bypass the soft-delete extension, so archived applications are left out here.
  _count: { select: { applications: { where: { deletedAt: null } } } },
} satisfies Prisma.TagSelect;

export type TagWithCountRow = Prisma.TagGetPayload<{ select: typeof tagWithCountFields }>;

/** The only place in the tags module that touches Prisma directly. Deleted tags are filtered by the extension. */
@Injectable()
export class TagsRepository {
  constructor(private readonly prisma: PrismaService) {}

  findManyByUserId(userId: string): Promise<TagWithCountRow[]> {
    return this.prisma.client.tag.findMany({
      where: { userId },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      select: tagWithCountFields,
    });
  }

  countByUserId(userId: string): Promise<number> {
    return this.prisma.client.tag.count({ where: { userId } });
  }

  /** Scoped by userId so one user can never see or change another's tag. */
  findByIdForUser(id: string, userId: string): Promise<TagRow | null> {
    return this.prisma.client.tag.findFirst({ where: { id, userId }, select: tagFields });
  }

  findByNameForUser(name: string, userId: string): Promise<TagRow | null> {
    return this.prisma.client.tag.findFirst({
      where: { userId, name: { equals: name, mode: "insensitive" } },
      select: tagFields,
    });
  }

  create(userId: string, data: { name: string; color: TagColor }): Promise<TagRow> {
    return this.prisma.client.tag.create({ data: { userId, ...data }, select: tagFields });
  }

  /** Bare id: ownership is the caller's job. */
  update(id: string, data: Prisma.TagUpdateInput): Promise<TagRow> {
    return this.prisma.client.tag.update({ where: { id }, data, select: tagFields });
  }

  /** Soft delete through the extension's `delete` override; applications stop showing it when read. */
  async delete(id: string): Promise<void> {
    await this.prisma.client.tag.delete({ where: { id } });
  }
}
