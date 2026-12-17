"use client";

import { useState } from "react";
import Link from "next/link";
import type { Tag } from "@job-tracker/types";
import { TAG_COLOR_CLASSES } from "@/lib/tags";
import { cn } from "@/lib/utils";

/**
 * Checkboxes named `tagIds`. Controlled, so the choice survives React 19
 * resetting the form after a failed submit (uncontrolled inputs would be wiped).
 */
export function TagPicker({
  tags,
  defaultSelected,
  errors,
}: {
  tags: Tag[];
  defaultSelected: string[];
  errors?: string[];
}) {
  const [selected, setSelected] = useState<Set<string>>(() => new Set(defaultSelected));

  const toggle = (id: string, checked: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">Tags</legend>
      {tags.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No tags yet.{" "}
          <Link href="/settings#tags" prefetch={false} className="underline">
            Create tags in Settings
          </Link>
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {tags.map((tag) => (
            <label
              key={tag.id}
              className={cn(
                "inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium",
                TAG_COLOR_CLASSES[tag.color],
                !selected.has(tag.id) && "opacity-60",
              )}
            >
              <input
                type="checkbox"
                name="tagIds"
                value={tag.id}
                checked={selected.has(tag.id)}
                onChange={(event) => toggle(tag.id, event.target.checked)}
              />
              {tag.name}
            </label>
          ))}
          <Link href="/settings#tags" prefetch={false} className="text-xs text-muted-foreground underline">
            Manage tags
          </Link>
        </div>
      )}
      {errors?.map((error) => (
        <p key={error} className="text-sm text-red-600">
          {error}
        </p>
      ))}
    </fieldset>
  );
}
