import type { Tag } from "@job-tracker/types";
import { TAG_COLOR_CLASSES } from "@/lib/tags";
import { cn } from "@/lib/utils";

export function TagChip({ tag, className }: { tag: Pick<Tag, "name" | "color">; className?: string }) {
  return (
    <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium", TAG_COLOR_CLASSES[tag.color], className)}>
      {tag.name}
    </span>
  );
}

/** Nothing at all for an application without tags. */
export function TagChips({ tags, className }: { tags: Pick<Tag, "id" | "name" | "color">[]; className?: string }) {
  if (tags.length === 0) return null;
  return (
    <ul aria-label="Tags" className={cn("flex flex-wrap gap-1", className)}>
      {tags.map((tag) => (
        <li key={tag.id}>
          <TagChip tag={tag} />
        </li>
      ))}
    </ul>
  );
}
