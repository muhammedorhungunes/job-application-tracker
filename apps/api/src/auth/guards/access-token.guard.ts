import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from "@nestjs/common";
import type { Request } from "express";
import { AuthService } from "../auth.service";

interface RequestWithCookies extends Request {
  cookies: Record<string, string | undefined>;
}

/**
 * Protects routes that require a logged-in user (reads the `access_token` cookie).
 * Also checks the user still exists: an access JWT outlives account deletion
 * by up to its TTL, and must not keep working for that time.
 */
@Injectable()
export class AccessTokenGuard implements CanActivate {
  constructor(private readonly authService: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithCookies>();
    const token = request.cookies["access_token"];
    if (!token) {
      throw new UnauthorizedException("Missing access token");
    }

    let payload: ReturnType<AuthService["verifyAccessToken"]>;
    try {
      payload = this.authService.verifyAccessToken(token);
    } catch {
      throw new UnauthorizedException("Invalid or expired access token");
    }
    if (!(await this.authService.isActiveUser(payload.sub))) {
      throw new UnauthorizedException("User no longer exists");
    }
    request.user = payload;
    return true;
  }
}
