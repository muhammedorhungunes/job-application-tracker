import { CreateTagInputSchema, UpdateTagInputSchema, type TagColor } from "@job-tracker/types";

/** Static class names per color so Tailwind keeps them; `dark:` follows the system theme like globals.css. */
export const TAG_COLOR_CLASSES: Record<TagColor, string> = {
  GRAY: "bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200",
  RED: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200",
  ORANGE: "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-200",
  YELLOW: "bg-yellow-100 text-yellow-800 dark:bg-yellow-950 dark:text-yellow-200",
  GREEN: "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-200",
  BLUE: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200",
  PURPLE: "bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-200",
  PINK: "bg-pink-100 text-pink-800 dark:bg-pink-950 dark:text-pink-200",
};

export const TAG_COLOR_LABELS: Record<TagColor, string> = {
  GRAY: "Gray",
  RED: "Red",
  ORANGE: "Orange",
  YELLOW: "Yellow",
  GREEN: "Green",
  BLUE: "Blue",
  PURPLE: "Purple",
  PINK: "Pink",
};

function field(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

export function parseCreateTagForm(formData: FormData) {
  return CreateTagInputSchema.safeParse({ name: field(formData, "name"), color: field(formData, "color") || undefined });
}

/** The edit form always sends both fields. */
export function parseUpdateTagForm(formData: FormData) {
  return UpdateTagInputSchema.safeParse({ name: field(formData, "name"), color: field(formData, "color") });
}

/** The tag checkboxes of the application form; duplicates are dropped by the schema. */
export function formTagIds(formData: FormData): string[] {
  return formData.getAll("tagIds").filter((value): value is string => typeof value === "string" && value !== "");
}

/** Same set of tag ids, ignoring order. */
export function sameTagIds(a: string[], b: string[]): boolean {
  const set = new Set(a);
  return set.size === new Set(b).size && b.every((id) => set.has(id));
}
