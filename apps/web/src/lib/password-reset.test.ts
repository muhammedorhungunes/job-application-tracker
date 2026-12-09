import { describe, expect, it } from "vitest";
import { parseResetPasswordForm, RESET_LINK_INVALID } from "./password-reset";

const token = "a".repeat(43);

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

describe("parseResetPasswordForm", () => {
  it("returns the token and password when both fields match", () => {
    expect(parseResetPasswordForm(form({ token, password: "new-password", confirmPassword: "new-password" }))).toEqual({
      data: { token, password: "new-password" },
    });
  });

  it("flags a confirmation that doesn't match", () => {
    expect(parseResetPasswordForm(form({ token, password: "new-password", confirmPassword: "other-pass" }))).toEqual({
      state: { fieldErrors: { confirmPassword: ["Passwords don't match"] } },
    });
  });

  it("flags a password that is too short", () => {
    const result = parseResetPasswordForm(form({ token, password: "short", confirmPassword: "short" }));
    expect("state" in result && result.state.fieldErrors?.password).toBeTruthy();
  });

  it("treats a broken token as an invalid link, not a field error", () => {
    expect(
      parseResetPasswordForm(form({ token: "nope", password: "new-password", confirmPassword: "new-password" })),
    ).toEqual({ state: { error: RESET_LINK_INVALID } });
  });
});
