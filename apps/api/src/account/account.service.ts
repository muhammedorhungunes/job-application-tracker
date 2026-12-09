import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import * as argon2 from "argon2";
import type { AccountExport, DeleteAccountInput } from "@job-tracker/types";
import { toAccountExport } from "./account-export";
import { AccountRepository } from "./account.repository";

@Injectable()
export class AccountService {
  constructor(private readonly repository: AccountRepository) {}

  async export(userId: string, now: Date = new Date()): Promise<AccountExport> {
    const row = await this.repository.findForExport(userId);
    if (!row) {
      throw new NotFoundException("User not found");
    }
    return toAccountExport(row, now);
  }

  /** Needs the current password; see AccountRepository.softDeleteAccount for what is deleted. */
  async deleteAccount(userId: string, input: DeleteAccountInput, now: Date = new Date()): Promise<void> {
    const passwordHash = await this.repository.findPasswordHash(userId);
    if (!passwordHash) {
      throw new NotFoundException("User not found");
    }
    // 403, not 401: the session is fine, and clients treat 401 as "log in again".
    if (!(await argon2.verify(passwordHash, input.password))) {
      throw new ForbiddenException("Wrong password");
    }
    await this.repository.softDeleteAccount(userId, now);
  }
}
