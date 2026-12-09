import { BullModule } from "@nestjs/bullmq";
import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { AuthRepository } from "./auth.repository";
import { AccessTokenGuard } from "./guards/access-token.guard";
import { RefreshTokenGuard } from "./guards/refresh-token.guard";
import { REMINDERS_QUEUE } from "../notifications/notifications.constants";

@Module({
  // No default secret/expiry here — access and refresh tokens use different
  // secrets and TTLs, passed explicitly on every sign()/verify() call
  // (see AuthService), so JwtModule only provides the JwtService instance.
  // The reminders queue carries the password reset e-mail; NotificationsModule's worker sends it.
  imports: [JwtModule.register({}), BullModule.registerQueue({ name: REMINDERS_QUEUE })],
  controllers: [AuthController],
  providers: [AuthService, AuthRepository, AccessTokenGuard, RefreshTokenGuard],
  // AccessTokenGuard is exported so other modules can protect their own
  // routes without redefining auth logic (see applications/applications.module.ts).
  exports: [AuthService, AccessTokenGuard],
})
export class AuthModule {}
