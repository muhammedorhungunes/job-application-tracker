import { UnauthorizedException, type ExecutionContext } from "@nestjs/common";
import type { AuthService } from "../auth.service";
import { AccessTokenGuard } from "./access-token.guard";

describe("AccessTokenGuard", () => {
  const payload = { sub: "user-1", email: "a@test.com" };
  let authService: { verifyAccessToken: jest.Mock; isActiveUser: jest.Mock };
  let guard: AccessTokenGuard;

  function contextWith(cookies: Record<string, string>): { context: ExecutionContext; request: { cookies: Record<string, string>; user?: unknown } } {
    const request: { cookies: Record<string, string>; user?: unknown } = { cookies };
    const context = { switchToHttp: () => ({ getRequest: () => request }) } as unknown as ExecutionContext;
    return { context, request };
  }

  beforeEach(() => {
    authService = { verifyAccessToken: jest.fn(() => payload), isActiveUser: jest.fn(async () => true) };
    guard = new AccessTokenGuard(authService as unknown as AuthService);
  });

  it("lets an active user through and attaches the payload", async () => {
    const { context, request } = contextWith({ access_token: "jwt" });

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(authService.isActiveUser).toHaveBeenCalledWith("user-1");
    expect(request.user).toEqual(payload);
  });

  it("rejects a missing or invalid token", async () => {
    await expect(guard.canActivate(contextWith({}).context)).rejects.toThrow(UnauthorizedException);

    authService.verifyAccessToken.mockImplementation(() => {
      throw new Error("bad signature");
    });
    await expect(guard.canActivate(contextWith({ access_token: "jwt" }).context)).rejects.toThrow(
      UnauthorizedException,
    );
    expect(authService.isActiveUser).not.toHaveBeenCalled();
  });

  it("rejects a valid token of a deleted user", async () => {
    authService.isActiveUser.mockResolvedValue(false);
    const { context, request } = contextWith({ access_token: "jwt" });

    await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
    expect(request.user).toBeUndefined();
  });
});
