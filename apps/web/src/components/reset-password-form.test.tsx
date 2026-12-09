import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { FormState } from "@/lib/form-state";
import { ResetPasswordForm } from "./reset-password-form";

const token = "t".repeat(43);

describe("ResetPasswordForm", () => {
  it("submits the token from the link with the new password", async () => {
    const action = vi.fn(async (_state: FormState, _data: FormData): Promise<FormState> => ({}));
    const { container } = render(<ResetPasswordForm token={token} action={action} />);

    fireEvent.change(screen.getByLabelText("New password"), { target: { value: "new-password" } });
    fireEvent.change(screen.getByLabelText("Repeat new password"), { target: { value: "new-password" } });
    await act(async () => {
      fireEvent.submit(container.querySelector("form")!);
    });

    const data = action.mock.calls[0]![1];
    expect(data.get("token")).toBe(token);
    expect(data.get("password")).toBe("new-password");
    expect(data.get("confirmPassword")).toBe("new-password");
  });

  it("offers a new link when the action says the link is invalid", async () => {
    const action = vi.fn(async (): Promise<FormState> => ({ error: "This reset link is invalid or has expired." }));
    const { container } = render(<ResetPasswordForm token={token} action={action} />);

    await act(async () => {
      fireEvent.submit(container.querySelector("form")!);
    });

    expect(screen.getByText(/invalid or has expired/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Request a new link" }).getAttribute("href")).toBe("/forgot-password");
  });
});
