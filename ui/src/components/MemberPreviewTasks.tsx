import { useState } from "react";
import { CircleCheck, Columns3, Inbox, List, Search } from "lucide-react";
import type { MemberPreview, MemberPreviewView } from "@/api/access";
import { taskStatusLabel } from "@/lib/task-status-presentation";
import { EmptyState } from "./EmptyState";
import { HorizontalScrollViewport } from "./HorizontalScrollViewport";
import { IssueStatusBadge } from "./StatusBadge";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

const boardStatuses = ["todo", "in_progress", "in_review", "done"];

export function MemberPreviewTasks({ tasks, view, hasMoreTasks }: {
  tasks: MemberPreview["tasks"];
  view: MemberPreviewView;
  hasMoreTasks: boolean;
}) {
  const [layout, setLayout] = useState<"list" | "board">("list");
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const matching = tasks.filter(({ title, identifier }) =>
    !query || title.toLowerCase().includes(query) || identifier?.toLowerCase().includes(query));
  const showBoard = view !== "inbox" && layout === "board";
  const columns = new Map<string, MemberPreview["tasks"]>();
  if (showBoard) {
    for (const task of matching) {
      const column = columns.get(task.status);
      if (column) column.push(task);
      else columns.set(task.status, [task]);
    }
  }
  const statuses = [...new Set([...boardStatuses, ...columns.keys()])];

  return (
    <section aria-label="Shared tasks" className="grid min-w-0 gap-4 rounded-xl border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 sm:px-5">
        {view === "inbox" ? (
          <h2 className="text-sm font-semibold text-secondary-foreground">Activity</h2>
        ) : (
          <div role="group" aria-label="Task layout" className="flex flex-wrap gap-2">
            <Button size="sm" variant={layout === "list" ? "secondary" : "ghost"}
              aria-pressed={layout === "list"} onClick={() => setLayout("list")}>
              <List aria-hidden /> List
            </Button>
            <Button size="sm" variant={layout === "board" ? "secondary" : "ghost"}
              aria-pressed={layout === "board"} onClick={() => setLayout("board")}>
              <Columns3 aria-hidden /> Board
            </Button>
          </div>
        )}
        <label className="relative w-full sm:w-auto">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input type="search" aria-label="Search tasks" placeholder="Search tasks" value={search}
            onChange={(event) => setSearch(event.currentTarget.value)} className="h-9 pl-9 text-base sm:text-sm" />
        </label>
      </div>
      {matching.length === 0 ? (
        <EmptyState
          graphic={view === "inbox" ? <Inbox className="size-9 text-muted-foreground" /> : <CircleCheck className="size-9 text-muted-foreground" />}
          message={query ? "No tasks match your search." : "No shared tasks to show."}
        />
      ) : showBoard ? (
        <HorizontalScrollViewport label="Task board columns" contentClassName="flex gap-4 px-4 pb-4 sm:px-5">
          {statuses.map((status) => {
            const items = columns.get(status) ?? [];
            return (
              <section key={status} aria-label={taskStatusLabel(status)}
                className="flex w-56 shrink-0 flex-col gap-3 rounded-lg bg-muted p-3">
                <h3 className="flex items-center gap-2 px-1 text-sm font-semibold">
                  {taskStatusLabel(status)}
                  <span className="text-xs font-normal text-muted-foreground">{items.length}</span>
                </h3>
                <ul className="grid gap-2">
                  {items.map(({ id, title, identifier }) => (
                    <li key={id} className="grid gap-1 rounded-lg border bg-card p-3 text-sm">
                      <span className="break-words font-medium">{title}</span>
                      {identifier && <span className="font-mono text-xs text-muted-foreground">{identifier}</span>}
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </HorizontalScrollViewport>
      ) : (
        <table aria-label={view === "inbox" ? "Inbox tasks" : "Task list"} className="w-full table-fixed text-left text-sm">
          <thead className="border-b text-muted-foreground">
            <tr>
              <th scope="col" className="px-4 py-2 font-medium sm:px-5">Name</th>
              <th scope="col" className="w-32 px-4 py-2 font-medium sm:w-40 sm:px-5">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {matching.map(({ id, title, identifier, status }) => (
              <tr key={id}>
                <td className="px-4 py-3 sm:px-5">
                  <span className="block break-words font-medium">{title}</span>
                  {identifier && <span className="font-mono text-xs text-muted-foreground">{identifier}</span>}
                </td>
                <td className="px-4 py-3 sm:px-5"><IssueStatusBadge status={status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {hasMoreTasks && <p className="px-4 pb-4 text-xs text-muted-foreground sm:px-5">Showing the 100 most recently updated tasks.</p>}
    </section>
  );
}
