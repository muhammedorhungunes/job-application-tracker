import { TagWithCountSchema } from "@job-tracker/types";
import { NewApplicationPanel } from "@/components/new-application-panel";
import { serverApiFetch } from "@/lib/session";
import { createApplication } from "../actions";

export default async function NewApplicationPage() {
  const tags = await serverApiFetch("/tags", TagWithCountSchema.array());
  return (
    // The layout is wide for the Kanban board; forms read better narrower.
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <h1 className="text-2xl font-semibold">New application</h1>
      <NewApplicationPanel action={createApplication} tags={tags} />
    </div>
  );
}
