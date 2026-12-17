import Link from "next/link";
import {
  ApplicationStatusValues,
  SalaryPeriodValues,
  WorkModeValues,
  type ApplicationListQuery,
  type Tag,
} from "@job-tracker/types";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SALARY_PERIOD_LABELS, formatStatus, formatWorkMode } from "@/lib/format";

const selectClassName = "h-9 rounded-md border border-border bg-transparent px-3 text-sm";

/**
 * Server component: a plain GET form, so submitting it just navigates to
 * /applications?q=...&status=... and the page re-renders with those filters.
 */
export function ApplicationFilters({
  filters,
  techOptions,
  tags,
}: {
  filters: ApplicationListQuery;
  techOptions: string[];
  tags: Tag[];
}) {
  // Keep a selected value that no longer exists (e.g. from an old link) visible in the select.
  const techValues = filters.tech && !techOptions.includes(filters.tech) ? [filters.tech, ...techOptions] : techOptions;

  return (
    <form
      method="get"
      action="/applications"
      role="search"
      aria-label="Filter applications"
      className="flex flex-col gap-3 rounded-lg border border-border p-4"
    >
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-48 flex-1 flex-col gap-1 text-sm">
          <span className="font-medium">Search</span>
          <Input
            name="q"
            type="search"
            placeholder="Position, company or location"
            maxLength={100}
            defaultValue={filters.q ?? ""}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Tech</span>
          <select name="tech" defaultValue={filters.tech ?? ""} className={selectClassName}>
            <option value="">Any</option>
            {techValues.map((tech) => (
              <option key={tech} value={tech}>
                {tech}
              </option>
            ))}
          </select>
        </label>
        {(tags.length > 0 || filters.tag) && (
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">Tag</span>
            <select name="tag" defaultValue={filters.tag ?? ""} className={selectClassName}>
              <option value="">Any</option>
              {tags.map((tag) => (
                <option key={tag.id} value={tag.id}>
                  {tag.name}
                </option>
              ))}
              {/* A deleted tag from an old link: keep it selectable so the filter stays visible. */}
              {filters.tag && !tags.some((tag) => tag.id === filters.tag) && (
                <option value={filters.tag}>Deleted tag</option>
              )}
            </select>
          </label>
        )}
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Work mode</span>
          <select name="workMode" defaultValue={filters.workMode ?? ""} className={selectClassName}>
            <option value="">Any</option>
            {WorkModeValues.map((mode) => (
              <option key={mode} value={mode}>
                {formatWorkMode(mode)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Applied from</span>
          <Input name="from" type="date" defaultValue={filters.from ?? ""} className="w-auto" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Applied to</span>
          <Input name="to" type="date" defaultValue={filters.to ?? ""} className="w-auto" />
        </label>
      </div>

      <fieldset className="flex flex-wrap items-end gap-3">
        <legend className="sr-only">Salary</legend>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Salary at least</span>
          <Input
            name="salaryAtLeast"
            inputMode="decimal"
            placeholder="60000"
            defaultValue={filters.salaryAtLeast ?? ""}
            className="w-32"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Salary at most</span>
          <Input
            name="salaryAtMost"
            inputMode="decimal"
            placeholder="80000"
            defaultValue={filters.salaryAtMost ?? ""}
            className="w-32"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Currency</span>
          <Input
            name="salaryCurrency"
            placeholder="EUR"
            maxLength={3}
            defaultValue={filters.salaryCurrency ?? ""}
            className="w-20 uppercase"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Per</span>
          <select name="salaryPeriod" defaultValue={filters.salaryPeriod ?? ""} className={selectClassName}>
            <option value="">Any</option>
            {SalaryPeriodValues.map((period) => (
              <option key={period} value={period}>
                {SALARY_PERIOD_LABELS[period]}
              </option>
            ))}
          </select>
        </label>
        <p className="pb-2 text-xs text-muted-foreground">
          Amounts need a currency and a period. Ranges that overlap match; no currency conversion.
        </p>
      </fieldset>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <legend className="sr-only">Status</legend>
          {ApplicationStatusValues.map((status) => (
            <label key={status} className="flex items-center gap-1.5">
              <input
                type="checkbox"
                name="status"
                value={status}
                defaultChecked={filters.status?.includes(status) ?? false}
              />
              {formatStatus(status)}
            </label>
          ))}
        </fieldset>
        <div className="flex gap-2">
          <Link href="/applications" prefetch={false} className={buttonVariants({ variant: "outline" })}>
            Clear
          </Link>
          <Button type="submit">Apply</Button>
        </div>
      </div>
    </form>
  );
}
