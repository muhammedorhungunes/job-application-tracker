import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { FormState } from "@/lib/form-state";
import { DeleteAccountForm } from "./delete-account-form";

describe("DeleteAccountForm", () => {
  it("sends the password and the confirmation", async () => {
    const action = vi.fn(async (_state: FormState, _data: FormData): Promise<FormState> => ({}));
    const { container } = render(<DeleteAccountForm action={action} />);

    fireEvent.change(screen.getByLabelText("Your password"), { target: { value: "secret" } });
    fireEvent.click(screen.getByLabelText(/can't be undone/));
    await act(async () => {
      fireEvent.submit(container.querySelector("form")!);
    });

    const data = action.mock.calls[0]![1];
    expect(data.get("password")).toBe("secret");
    expect(data.get("confirm")).toBe("on");
  });

  it("shows a wrong password next to the field", async () => {
    const action = vi.fn(async (): Promise<FormState> => ({ fieldErrors: { password: ["Wrong password"] } }));
    const { container } = render(<DeleteAccountForm action={action} />);

    await act(async () => {
      fireEvent.submit(container.querySelector("form")!);
    });

    expect(screen.getByText("Wrong password")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Delete account" })).toBeTruthy();
  });
});
