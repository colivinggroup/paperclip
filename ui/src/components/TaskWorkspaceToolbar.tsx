import { ListTodo, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export interface TaskWorkspacePresentation {
  title: string;
  context?: string;
  icon?: LucideIcon;
}

export function TaskWorkspaceHeading({ title, context, icon: Icon = ListTodo }: TaskWorkspacePresentation) {
  return (
    <div className="task-workspace-heading flex min-w-0 items-center gap-4">
      <span className="task-workspace-heading-icon grid size-12 shrink-0 place-items-center rounded-xl" aria-hidden>
        <Icon className="size-5" />
      </span>
      <div className="grid min-w-0 gap-1">
        {context && <p className="truncate text-sm text-muted-foreground">{context}</p>}
        <h1 className="break-words text-2xl font-semibold tracking-tight">{title}</h1>
      </div>
    </div>
  );
}

export function WorkspacePageHeader({ actions, ...heading }: TaskWorkspacePresentation & { actions?: ReactNode }) {
  return (
    <header className="flex min-w-0 flex-wrap items-center justify-between gap-4 rounded-xl border bg-card px-4 py-4 sm:px-6 sm:py-5">
      <TaskWorkspaceHeading {...heading} />
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function TaskWorkspaceToolbar({ heading, actions, search, views, controls, label = "Task controls" }: {
  heading?: ReactNode;
  actions: ReactNode;
  search: ReactNode;
  views?: ReactNode;
  controls: ReactNode;
  label?: string;
}) {
  return (
    <div role="toolbar" aria-label={label} className="task-workspace-toolbar overflow-hidden rounded-xl border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6 sm:py-5">
        {heading}
        <div className="flex w-full min-w-0 max-w-full flex-wrap items-center gap-3 sm:ml-auto sm:w-auto">
          {actions}
          <div className="task-workspace-search min-w-0 max-w-full grow basis-(--sz-160px) sm:flex-none">{search}</div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-t px-4 py-3 sm:px-6">
        {views && <div className="flex min-w-0 flex-wrap items-center gap-3">{views}</div>}
        <div className="task-workspace-controls flex min-w-0 flex-wrap items-center gap-2 sm:ml-auto">{controls}</div>
      </div>
    </div>
  );
}
