import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ApplicationForm } from "./application-form";

describe("ApplicationForm", () => {
  it("pre-fills a new application from initialValues", () => {
    render(
      <ApplicationForm
        action={vi.fn()}
        initialValues={{ companyName: "Acme Inc", position: "Backend Engineer", techStack: "TypeScript, Go" }}
        submitLabel="Add application"
      />,
    );

    expect(screen.getByLabelText("Company")).toHaveValue("Acme Inc");
    expect(screen.getByLabelText("Position")).toHaveValue("Backend Engineer");
    expect(screen.getByLabelText("Tech stack")).toHaveValue("TypeScript, Go");
  });

  it("shows a stored salary without trailing .00 and defaults a new one to EUR per year", () => {
    const { unmount } = render(
      <ApplicationForm
        action={vi.fn()}
        application={{
          id: "app-1",
          position: "Dev",
          status: "APPLIED",
          source: null,
          url: null,
          appliedAt: null,
          notes: null,
          techStack: [],
          location: "Berlin",
          workMode: "REMOTE",
          salaryMin: "60000.00",
          salaryMax: "75000.50",
          salaryCurrency: "USD",
          salaryPeriod: "MONTH",
          createdAt: "2026-09-01T00:00:00.000Z",
          updatedAt: "2026-09-01T00:00:00.000Z",
          company: { id: "company-1", name: "Acme Inc" },
          tags: [],
        }}
        submitLabel="Save changes"
      />,
    );

    expect(screen.getByLabelText("Location")).toHaveValue("Berlin");
    expect(screen.getByLabelText("Work mode")).toHaveValue("REMOTE");
    expect(screen.getByLabelText("From")).toHaveValue("60000");
    expect(screen.getByLabelText("To")).toHaveValue("75000.50");
    expect(screen.getByLabelText("Currency")).toHaveValue("USD");
    expect(screen.getByLabelText("Per")).toHaveValue("MONTH");
    unmount();

    render(<ApplicationForm action={vi.fn()} submitLabel="Add application" />);
    expect(screen.getByLabelText("Work mode")).toHaveValue("");
    expect(screen.getByLabelText("Currency")).toHaveValue("EUR");
    expect(screen.getByLabelText("Per")).toHaveValue("YEAR");
  });

  it("checks the application's tags and lets the user toggle them", () => {
    render(
      <ApplicationForm
        action={vi.fn()}
        application={{
          id: "app-1",
          position: "Dev",
          status: "APPLIED",
          source: null,
          url: null,
          appliedAt: null,
          notes: null,
          techStack: [],
          location: null,
          workMode: null,
          salaryMin: null,
          salaryMax: null,
          salaryCurrency: null,
          salaryPeriod: null,
          createdAt: "2026-09-01T00:00:00.000Z",
          updatedAt: "2026-09-01T00:00:00.000Z",
          company: { id: "company-1", name: "Acme Inc" },
          tags: [{ id: "tag-2", name: "Remote", color: "GREEN" }],
        }}
        tags={[
          { id: "tag-1", name: "Dream job", color: "PINK" },
          { id: "tag-2", name: "Remote", color: "GREEN" },
        ]}
        submitLabel="Save changes"
      />,
    );

    const dream = screen.getByRole<HTMLInputElement>("checkbox", { name: "Dream job" });
    const remote = screen.getByRole<HTMLInputElement>("checkbox", { name: "Remote" });
    expect(dream.checked).toBe(false);
    expect(remote.checked).toBe(true);
    expect(dream.name).toBe("tagIds");
    expect(dream.value).toBe("tag-1");

    fireEvent.click(dream);
    fireEvent.click(remote);
    expect(dream.checked).toBe(true);
    expect(remote.checked).toBe(false);
  });

  it("points to Settings when the user has no tags", () => {
    render(<ApplicationForm action={vi.fn()} submitLabel="Add application" />);

    expect(screen.getByRole("link", { name: "Create tags in Settings" }).getAttribute("href")).toBe("/settings#tags");
  });
});
