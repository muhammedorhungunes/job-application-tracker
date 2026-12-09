import { Body, Controller, Delete, Get, Header, HttpCode, HttpStatus, Res, UseGuards } from "@nestjs/common";
import type { Response } from "express";
import { DeleteAccountInputSchema, type AccountExport, type DeleteAccountInput } from "@job-tracker/types";
import { clearAuthCookies } from "../auth/auth-cookies";
import { AccessTokenGuard } from "../auth/guards/access-token.guard";
import type { AccessTokenPayload } from "../auth/auth.types";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import { AccountService } from "./account.service";

@Controller("account")
@UseGuards(AccessTokenGuard)
export class AccountController {
  constructor(private readonly accountService: AccountService) {}

  /** Everything the user stored, as a JSON download. */
  @Get("export")
  @Header("Cache-Control", "no-store")
  async export(
    @CurrentUser() user: AccessTokenPayload,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AccountExport> {
    const data = await this.accountService.export(user.sub);
    const day = data.exportedAt.slice(0, 10);
    res.setHeader("Content-Disposition", `attachment; filename="job-tracker-export-${day}.json"`);
    return data;
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Body(new ZodValidationPipe(DeleteAccountInputSchema)) body: DeleteAccountInput,
    @CurrentUser() user: AccessTokenPayload,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.accountService.deleteAccount(user.sub, body);
    clearAuthCookies(res);
  }
}
