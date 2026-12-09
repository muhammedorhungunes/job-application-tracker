import { describe, expect, it } from "vitest";
import { parseDeleteAccountForm } from "./account";

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

describe("parseDeleteAccountForm", () => {
  it("returns the password when the box is ticked", () => {
    expect(parseDeleteAccountForm(form({ password: "secret", confirm: "on" }))).toEqual({ data: { password: "secret" } });
  });

  it("asks for the confirmation and the password", () => {
    expect(parseDeleteAccountForm(form({ password: "secret" }))).toEqual({
      state: { fieldErrors: { confirm: ["Please confirm"] } },
    });
    expect(parseDeleteAccountForm(form({ password: "", confirm: "on" }))).toEqual({
      state: { fieldErrors: { password: ["Enter your password"] } },
    });
  });
});
