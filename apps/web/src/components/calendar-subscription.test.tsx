import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CalendarFeedState } from "@/app/settings/actions";
import { CalendarSubscription } from "./calendar-subscription";

const created: CalendarFeedState = { token: "t".repeat(43), createdAt: "2026-12-08T10:00:00.000Z" };
const feedUrl = `http://localhost:3001/calendar-feed/${"t".repeat(43)}.ics`;

function renderSubscription(createdAt: string | null, createAction = vi.fn(async () => created)) {
  const deleteAction = vi.fn(async () => undefined);
  const view = render(
    <CalendarSubscription createdAt={createdAt} createAction={createAction} deleteAction={deleteAction} />,
  );
  const rerender = (next: string | null) =>
    view.rerender(<CalendarSubscription createdAt={next} createAction={createAction} deleteAction={deleteAction} />);
  return { ...view, rerender, createAction };
}

describe("CalendarSubscription", () => {
  afterEach(() => vi.restoreAllMocks());

  it("offers to create a link when there is none", () => {
    renderSubscription(null);

    expect(screen.getByRole("button", { name: "Create subscription link" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Turn off" })).toBeNull();
    expect(screen.queryByLabelText("Your subscription link")).toBeNull();
  });

  it("shows the new link once, until the stored link changes", async () => {
    const { container, rerender, createAction } = renderSubscription(null);

    await act(async () => {
      fireEvent.submit(container.querySelector("form")!);
    });
    // The server action revalidates the page, which passes the new date down.
    rerender(created.createdAt!);

    expect(createAction).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText<HTMLInputElement>("Your subscription link").value).toBe(feedUrl);
    expect(screen.getByRole("link", { name: "Open in calendar app" }).getAttribute("href")).toBe(
      feedUrl.replace("http:", "webcal:"),
    );
    expect(screen.getByText(/only shown once/)).toBeTruthy();

    // Turned off (or replaced elsewhere): the old URL must not linger.
    rerender(null);
    expect(screen.queryByLabelText("Your subscription link")).toBeNull();
  });

  it("for an existing link, offers a new one or turning it off, asking first", async () => {
    const { container, createAction } = renderSubscription("2026-12-01T09:00:00.000Z");
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);

    expect(screen.queryByLabelText("Your subscription link")).toBeNull();
    expect(screen.getByText(/Lost it\? Create a new one/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Turn off" })).toBeTruthy();

    await act(async () => {
      fireEvent.submit(container.querySelector("form")!);
    });

    expect(confirm).toHaveBeenCalledWith("Create a new link? The old link will stop working.");
    expect(createAction).not.toHaveBeenCalled();
  });

  it("shows an error from the action", async () => {
    const { container } = renderSubscription(null, vi.fn(async () => ({ error: "Couldn't create the link." })));

    await act(async () => {
      fireEvent.submit(container.querySelector("form")!);
    });

    expect(screen.getByText("Couldn't create the link.")).toBeTruthy();
  });
});
