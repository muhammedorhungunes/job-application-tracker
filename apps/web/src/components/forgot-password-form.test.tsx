import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { FormState } from "@/lib/form-state";
import { ForgotPasswordForm } from "./forgot-password-form";

async function submit(container: HTMLElement) {
  await act(async () => {
    fireEvent.submit(container.querySelector("form")!);
  });
}

describe("ForgotPasswordForm", () => {
  it("replaces the form with the action's message after sending", async () => {
    const action = vi.fn(async (): Promise<FormState> => ({ message: "If an account exists, we sent a link." }));
    const { container } = render(<ForgotPasswordForm action={action} />);

    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "a@test.com" } });
    await submit(container);

    expect(action).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status").textContent).toBe("If an account exists, we sent a link.");
    expect(screen.queryByRole("button", { name: "Send reset link" })).toBeNull();
  });

  it("keeps the form and shows errors", async () => {
    const action = vi.fn(async (): Promise<FormState> => ({ fieldErrors: { email: ["Invalid email"] } }));
    const { container } = render(<ForgotPasswordForm action={action} />);

    await submit(container);

    expect(screen.getByText("Invalid email")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Send reset link" })).toBeTruthy();
  });
});
