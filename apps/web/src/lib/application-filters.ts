import { ApplicationListQuerySchema, type ApplicationListQuery } from "@job-tracker/types";

type SearchParams = Record<string, string | string[] | undefined>;

const FILTER_KEYS = [
  "q",
  "status",
  "tech",
  "tag",
  "workMode",
  "from",
  "to",
  "salaryCurrency",
  "salaryPeriod",
  "salaryAtLeast",
  "salaryAtMost",
] as const satisfies readonly (keyof ApplicationListQuery)[];

/**
 * Parses the board page's URL search params. A hand-edited or stale URL
 * shouldn't break the page, so invalid fields are dropped and the valid ones
 * are kept (`?status=NOPE&q=acme` still searches for "acme").
 */
export function parseFilters(searchParams: SearchParams): ApplicationListQuery {
  const input: Partial<Record<(typeof FILTER_KEYS)[number], unknown>> = {};
  for (const key of FILTER_KEYS) {
    if (searchParams[key] !== undefined) input[key] = searchParams[key];
  }

  // Cross-field checks only run once every field is valid, so dropping a bad
  // field can reveal a new issue (an invalid currency, then the amount that
  // needed it). Each pass drops at least one key, so this ends.
  for (;;) {
    const result = ApplicationListQuerySchema.safeParse(input);
    if (result.success) return result.data;
    let dropped = false;
    for (const issue of result.error.issues) {
      const key = issue.path[0];
      if (typeof key === "string" && key in input) {
        delete input[key as keyof typeof input];
        dropped = true;
      }
    }
    if (!dropped) return {};
  }
}

/** Query string for GET /applications (and the board URL); statuses become repeated keys. */
export function toQueryString(filters: ApplicationListQuery): string {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  for (const status of filters.status ?? []) params.append("status", status);
  if (filters.tech) params.set("tech", filters.tech);
  if (filters.tag) params.set("tag", filters.tag);
  if (filters.workMode) params.set("workMode", filters.workMode);
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  if (filters.salaryCurrency) params.set("salaryCurrency", filters.salaryCurrency);
  if (filters.salaryPeriod) params.set("salaryPeriod", filters.salaryPeriod);
  if (filters.salaryAtLeast) params.set("salaryAtLeast", filters.salaryAtLeast);
  if (filters.salaryAtMost) params.set("salaryAtMost", filters.salaryAtMost);
  const query = params.toString();
  return query ? `?${query}` : "";
}

export function hasActiveFilters(filters: ApplicationListQuery): boolean {
  return toQueryString(filters) !== "";
}
