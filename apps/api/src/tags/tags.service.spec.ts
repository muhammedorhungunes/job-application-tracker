import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { MAX_TAGS_PER_USER } from "@job-tracker/types";
import { TagsRepository, type TagRow } from "./tags.repository";
import { TagsService } from "./tags.service";

describe("TagsService", () => {
  let service: TagsService;
  let repository: jest.Mocked<TagsRepository>;

  const tag: TagRow = { id: "tag-1", name: "Remote", color: "GREEN" };

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      providers: [
        TagsService,
        {
          provide: TagsRepository,
          useValue: {
            findManyByUserId: jest.fn(),
            countByUserId: jest.fn(),
            findByIdForUser: jest.fn(),
            findByNameForUser: jest.fn(),
            create: jest.fn(),
            update: jest.fn(),
            delete: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get(TagsService);
    repository = module.get(TagsRepository);
  });

  afterEach(() => jest.clearAllMocks());

  describe("list", () => {
    it("returns the user's tags with their application counts", async () => {
      repository.findManyByUserId.mockResolvedValue([{ ...tag, _count: { applications: 3 } }]);

      await expect(service.list("user-1")).resolves.toEqual([
        { id: "tag-1", name: "Remote", color: "GREEN", applicationCount: 3 },
      ]);
      expect(repository.findManyByUserId).toHaveBeenCalledWith("user-1");
    });
  });

  describe("create", () => {
    it("creates a tag, gray by default", async () => {
      repository.countByUserId.mockResolvedValue(0);
      repository.findByNameForUser.mockResolvedValue(null);
      repository.create.mockResolvedValue({ ...tag, color: "GRAY" });

      const result = await service.create("user-1", { name: "Remote" });

      expect(repository.create).toHaveBeenCalledWith("user-1", { name: "Remote", color: "GRAY" });
      expect(result).toEqual({ id: "tag-1", name: "Remote", color: "GRAY" });
    });

    it("keeps the given color", async () => {
      repository.countByUserId.mockResolvedValue(0);
      repository.findByNameForUser.mockResolvedValue(null);
      repository.create.mockResolvedValue(tag);

      await service.create("user-1", { name: "Remote", color: "GREEN" });

      expect(repository.create).toHaveBeenCalledWith("user-1", { name: "Remote", color: "GREEN" });
    });

    it("rejects a name the user already has, ignoring case", async () => {
      repository.countByUserId.mockResolvedValue(1);
      repository.findByNameForUser.mockResolvedValue(tag);

      await expect(service.create("user-1", { name: "remote" })).rejects.toBeInstanceOf(ConflictException);
      expect(repository.findByNameForUser).toHaveBeenCalledWith("remote", "user-1");
      expect(repository.create).not.toHaveBeenCalled();
    });

    it("rejects a new tag once the user has the maximum", async () => {
      repository.countByUserId.mockResolvedValue(MAX_TAGS_PER_USER);

      await expect(service.create("user-1", { name: "One more" })).rejects.toBeInstanceOf(BadRequestException);
      expect(repository.create).not.toHaveBeenCalled();
    });
  });

  describe("update", () => {
    it("changes name and color", async () => {
      repository.findByIdForUser.mockResolvedValue(tag);
      repository.findByNameForUser.mockResolvedValue(null);
      repository.update.mockResolvedValue({ id: "tag-1", name: "Hybrid", color: "BLUE" });

      const result = await service.update("user-1", "tag-1", { name: "Hybrid", color: "BLUE" });

      expect(repository.findByIdForUser).toHaveBeenCalledWith("tag-1", "user-1");
      expect(repository.update).toHaveBeenCalledWith("tag-1", { name: "Hybrid", color: "BLUE" });
      expect(result).toEqual({ id: "tag-1", name: "Hybrid", color: "BLUE" });
    });

    it("allows changing only the case of its own name", async () => {
      repository.findByIdForUser.mockResolvedValue(tag);
      repository.findByNameForUser.mockResolvedValue(tag);
      repository.update.mockResolvedValue({ ...tag, name: "REMOTE" });

      await expect(service.update("user-1", "tag-1", { name: "REMOTE" })).resolves.toMatchObject({ name: "REMOTE" });
    });

    it("rejects a name another tag has", async () => {
      repository.findByIdForUser.mockResolvedValue(tag);
      repository.findByNameForUser.mockResolvedValue({ id: "tag-2", name: "Hybrid", color: "GRAY" });

      await expect(service.update("user-1", "tag-1", { name: "hybrid" })).rejects.toBeInstanceOf(ConflictException);
      expect(repository.update).not.toHaveBeenCalled();
    });

    it("doesn't check the name when only the color changes", async () => {
      repository.findByIdForUser.mockResolvedValue(tag);
      repository.update.mockResolvedValue({ ...tag, color: "RED" });

      await service.update("user-1", "tag-1", { color: "RED" });

      expect(repository.findByNameForUser).not.toHaveBeenCalled();
      expect(repository.update).toHaveBeenCalledWith("tag-1", { color: "RED" });
    });

    it("404s for a tag that isn't the user's", async () => {
      repository.findByIdForUser.mockResolvedValue(null);

      await expect(service.update("user-1", "tag-9", { color: "RED" })).rejects.toBeInstanceOf(NotFoundException);
      expect(repository.update).not.toHaveBeenCalled();
    });
  });

  describe("delete", () => {
    it("soft-deletes the user's tag", async () => {
      repository.findByIdForUser.mockResolvedValue(tag);

      await service.delete("user-1", "tag-1");

      expect(repository.delete).toHaveBeenCalledWith("tag-1");
    });

    it("404s for a tag that isn't the user's", async () => {
      repository.findByIdForUser.mockResolvedValue(null);

      await expect(service.delete("user-1", "tag-9")).rejects.toBeInstanceOf(NotFoundException);
      expect(repository.delete).not.toHaveBeenCalled();
    });
  });
});
