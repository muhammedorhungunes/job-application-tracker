import { describe, expect, it } from "vitest";
import { TagColorValues } from "@job-tracker/types";
import { formTagIds, parseCreateTagForm, parseUpdateTagForm, sameTagIds, TAG_COLOR_CLASSES, TAG_COLOR_LABELS } from "./tags";

function formData(values: [string, string][]): FormData {
  const data = new FormData();
  for (const [key, value] of values) data.append(key, value);
  return data;
}

describe("parseCreateTagForm", () => {
  it("trims the name and keeps the color", () => {
    expect(parseCreateTagForm(formData([["name", "  Remote "], ["color", "GREEN"]])).data).toEqual({
      name: "Remote",
      color: "GREEN",
    });
  });

  it("rejects an empty or too long name and an unknown color", () => {
    expect(parseCreateTagForm(formData([["name", " "]])).success).toBe(false);
    expect(parseCreateTagForm(formData([["name", "x".repeat(31)]])).success).toBe(false);
    expect(parseCreateTagForm(formData([["name", "Remote"], ["color", "MAUVE"]])).success).toBe(false);
  });
});

describe("parseUpdateTagForm", () => {
  it("sends name and color", () => {
    expect(parseUpdateTagForm(formData([["name", "Hybrid"], ["color", "BLUE"]])).data).toEqual({ name: "Hybrid", color: "BLUE" });
  });
});

describe("formTagIds / sameTagIds", () => {
  it("collects every checked id", () => {
    expect(formTagIds(formData([["tagIds", "a"], ["tagIds", "b"], ["other", "c"]]))).toEqual(["a", "b"]);
  });

  it("compares ignoring order", () => {
    expect(sameTagIds(["a", "b"], ["b", "a"])).toBe(true);
    expect(sameTagIds(["a"], ["a", "b"])).toBe(false);
    expect(sameTagIds([], [])).toBe(true);
  });
});

it("has classes and a label for every color", () => {
  for (const color of TagColorValues) {
    expect(TAG_COLOR_CLASSES[color]).toBeTruthy();
    expect(TAG_COLOR_LABELS[color]).toBeTruthy();
  }
});
