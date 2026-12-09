import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { AccountRepository } from "./account.repository";
import { AccountService } from "./account.service";

jest.mock("argon2", () => ({
  verify: jest.fn(async (hash: string, value: string) => hash === `hashed:${value}`),
}));

describe("AccountService", () => {
  let service: AccountService;
  let repository: { findForExport: jest.Mock; findPasswordHash: jest.Mock; softDeleteAccount: jest.Mock };
  const now = new Date("2026-12-10T08:00:00.000Z");

  beforeEach(async () => {
    repository = { findForExport: jest.fn(), findPasswordHash: jest.fn(), softDeleteAccount: jest.fn() };
    const module = await Test.createTestingModule({
      providers: [AccountService, { provide: AccountRepository, useValue: repository }],
    }).compile();
    service = module.get(AccountService);
  });

  describe("export", () => {
    it("maps the user's rows to the export file", async () => {
      repository.findForExport.mockResolvedValue({
        email: "a@test.com",
        name: "A",
        createdAt: new Date("2026-10-01T00:00:00.000Z"),
        timeZone: null,
        staleDigestEnabled: true,
        staleDays: null,
        interviewRemindersEnabled: true,
        followUpRemindersEnabled: true,
        applications: [],
      });

      const result = await service.export("user-1", now);

      expect(repository.findForExport).toHaveBeenCalledWith("user-1");
      expect(result).toMatchObject({ exportedAt: now.toISOString(), user: { email: "a@test.com" }, applications: [] });
    });

    it("404s for a missing user", async () => {
      repository.findForExport.mockResolvedValue(null);
      await expect(service.export("user-1", now)).rejects.toThrow(NotFoundException);
    });
  });

  describe("deleteAccount", () => {
    it("soft-deletes the account with the right password", async () => {
      repository.findPasswordHash.mockResolvedValue("hashed:password123");

      await service.deleteAccount("user-1", { password: "password123" }, now);

      expect(repository.softDeleteAccount).toHaveBeenCalledWith("user-1", now);
    });

    it("refuses a wrong password and deletes nothing", async () => {
      repository.findPasswordHash.mockResolvedValue("hashed:password123");

      await expect(service.deleteAccount("user-1", { password: "nope" }, now)).rejects.toThrow(ForbiddenException);
      expect(repository.softDeleteAccount).not.toHaveBeenCalled();
    });

    it("404s for a missing user", async () => {
      repository.findPasswordHash.mockResolvedValue(null);

      await expect(service.deleteAccount("user-1", { password: "x" }, now)).rejects.toThrow(NotFoundException);
    });
  });
});
