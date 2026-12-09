import type { Response } from "express";

/** Ends the browser session; shared by logout and account deletion. */
export function clearAuthCookies(res: Response): void {
  res.clearCookie("access_token");
  res.clearCookie("refresh_token", { path: "/auth" });
}
