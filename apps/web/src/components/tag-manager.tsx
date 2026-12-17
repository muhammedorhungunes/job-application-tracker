import { MAX_TAGS_PER_USER, type TagWithCount } from "@job-tracker/types";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { TagChip } from "@/components/tag-chip";
import { TagForm } from "@/components/tag-form";
import type { FormState } from "@/lib/form-state";

type FormAction = (state: FormState, formData: FormData) => Promise<FormState>;

/** Server component; the per-tag actions are passed in as factories so this stays testable. */
export function TagManager({
  tags,
  createAction,
  updateAction,
  deleteAction,
}: {
  /** Sorted by name, as the API returns them. */
  tags: TagWithCount[];
  createAction: FormAction;
  updateAction: (tagId: string) => FormAction;
  deleteAction: (tagId: string) => () => Promise<void>;
}) {
  return (
    <section id="tags" className="flex w-full max-w-xl flex-col gap-4">
      <h2 className="font-medium">Tags</h2>
      <p className="-mt-2 text-sm text-muted-foreground">
        Label your applications, then filter the board by tag. Renaming or deleting a tag changes it everywhere.
      </p>
      {tags.length === 0 && <p className="text-sm text-muted-foreground">No tags yet.</p>}
      {tags.length > 0 && (
        <ul aria-label="Your tags" className="flex flex-col gap-2">
          {tags.map((tag) => (
            <li key={tag.id} className="flex flex-col gap-2 rounded-md border border-border p-3 text-sm">
              <div className="flex items-center justify-between gap-4">
                <TagChip tag={tag} />
                <span className="text-muted-foreground">
                  {tag.applicationCount === 1 ? "1 application" : `${tag.applicationCount} applications`}
                </span>
              </div>
              <div className="flex items-start gap-2">
                <details className="flex-1">
                  <summary className="cursor-pointer text-xs text-muted-foreground">Edit</summary>
                  <div className="mt-2">
                    <TagForm action={updateAction(tag.id)} tag={tag} submitLabel="Save" />
                  </div>
                </details>
                <ConfirmSubmitButton
                  action={deleteAction(tag.id)}
                  confirmMessage={`Delete the tag "${tag.name}"? It's removed from every application.`}
                  label="Delete"
                  size="sm"
                />
              </div>
            </li>
          ))}
        </ul>
      )}
      {tags.length < MAX_TAGS_PER_USER ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">New tag</h3>
          <TagForm action={createAction} submitLabel="Add tag" />
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">You have the maximum of {MAX_TAGS_PER_USER} tags.</p>
      )}
    </section>
  );
}
