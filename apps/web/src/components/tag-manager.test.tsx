import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MAX_TAGS_PER_USER, type TagWithCount } from "@job-tracker/types";
import { TagManager } from "./tag-manager";

const actions = {
  createAction: vi.fn(),
  updateAction: () => vi.fn(),
  deleteAction: () => vi.fn(),
};

function tag(overrides: Partial<TagWithCount> & Pick<TagWithCount, "id" | "name">): TagWithCount {
  return { color: "GRAY", applicationCount: 0, ...overrides };
}

describe("TagManager", () => {
  it("shows an empty state and the new tag form", () => {
    render(<TagManager tags={[]} {...actions} />);

    expect(screen.getByText("No tags yet.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add tag" })).toBeTruthy();
  });

  it("lists each tag with its application count, an edit form and a delete button", () => {
    render(
      <TagManager
        tags={[tag({ id: "a", name: "Dream job", color: "PINK", applicationCount: 1 }), tag({ id: "b", name: "Remote", applicationCount: 3 })]}
        {...actions}
      />,
    );

    const items = within(screen.getByRole("list", { name: "Your tags" })).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    const first = within(items[0]!);
    expect(first.getByText("Dream job")).toBeTruthy();
    expect(first.getByText("1 application")).toBeTruthy();
    expect(first.getByRole<HTMLInputElement>("textbox", { name: "Name" }).value).toBe("Dream job");
    expect(first.getByRole<HTMLSelectElement>("combobox", { name: "Color" }).value).toBe("PINK");
    expect(first.getByRole("button", { name: "Delete" })).toBeTruthy();
    expect(within(items[1]!).getByText("3 applications")).toBeTruthy();
  });

  it("hides the new tag form at the limit", () => {
    const tags = Array.from({ length: MAX_TAGS_PER_USER }, (_, i) => tag({ id: `t${i}`, name: `Tag ${i}` }));
    render(<TagManager tags={tags} {...actions} />);

    expect(screen.queryByRole("button", { name: "Add tag" })).toBeNull();
    expect(screen.getByText(`You have the maximum of ${MAX_TAGS_PER_USER} tags.`)).toBeTruthy();
  });
});
