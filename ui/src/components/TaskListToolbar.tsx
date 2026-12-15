import type { ComponentProps, ReactNode, Ref } from "react";
import { ChevronDown, CirclePlus, Columns3, List, ListTree } from "lucide-react";
import { IssueFiltersPopover } from "./IssueFiltersPopover";
import { IssueSearchInput } from "./IssueSearchInput";
import { Button } from "./ui/button";
import { TaskWorkspaceHeading, TaskWorkspaceToolbar } from "./TaskWorkspaceToolbar";
import { ToolbarSearch } from "./ToolbarSearch";
import { FlyoutHeader, FlyoutOptions } from "./ui/flyout";
import { DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "./ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";
import { taskListViews as views, type TaskListView } from "@/lib/task-list-views";

/** Canonical proposed task toolbar; review under Components / Toolbars / Tasks. */
export function TaskListToolbar({ view, onViewChange, viewOptions = views, viewControl, query, onQueryChange, searchRef, layout, onLayoutChange, allExpanded, onToggleExpanded, onNewTask, filters, workspace = false }: {
  view: TaskListView;
  onViewChange: (view: TaskListView) => void;
  viewOptions?: readonly { value: TaskListView; label: string }[];
  viewControl?: ReactNode;
  query: string;
  onQueryChange: (query: string) => void;
  searchRef?: Ref<HTMLInputElement>;
  layout: "list" | "board";
  onLayoutChange: (layout: "list" | "board") => void;
  allExpanded: boolean;
  onToggleExpanded: () => void;
  onNewTask: () => void;
  filters: ComponentProps<typeof IssueFiltersPopover>;
  workspace?: boolean;
}) {
  const selectedView = viewOptions.find((option) => option.value === view);
  const viewsMenu = viewControl ?? (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="design-toolbar-button design-view-trigger"
          aria-label={`Task view: ${selectedView?.label ?? "Tasks"}`}>
          {selectedView?.label ?? "Tasks"}<ChevronDown aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent collisionPadding={8} align="start" className="task-list-options" aria-label="Task views">
        <DropdownMenuLabel asChild><FlyoutHeader className="task-list-options-heading">Views</FlyoutHeader></DropdownMenuLabel>
        <DropdownMenuRadioGroup asChild value={view} onValueChange={value => onViewChange(value as TaskListView)}>
          <FlyoutOptions className="task-list-options-items">
            {viewOptions.map(option => <DropdownMenuRadioItem className="task-list-options-item" key={option.value} value={option.value}>{option.label}</DropdownMenuRadioItem>)}
          </FlyoutOptions>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
  const search = workspace ? (
    <IssueSearchInput toolbar value={query} onDebouncedChange={onQueryChange} inputRef={searchRef} />
  ) : (
    <ToolbarSearch query={query} onQueryChange={onQueryChange} inputRef={searchRef} label="Search tasks" placeholder="Search tasks…" />
  );
  const layoutControl = (
    <div className={workspace ? "task-workspace-view-switch" : "design-view-toggle"} role="group" aria-label="Task layout">
      {([{ value: "list", label: "List", icon: List }, { value: "board", label: "Board", icon: Columns3 }] as const).map(({ value, label, icon: Icon }) => (
        <Tooltip key={value}>
          <TooltipTrigger asChild>
            <Button variant={workspace && layout === value ? "secondary" : "ghost"}
              className={workspace ? undefined : "design-toolbar-button design-toolbar-icon"}
              aria-label={`${label} view`} aria-pressed={layout === value} onClick={() => onLayoutChange(value)}>
              <Icon aria-hidden />{workspace && label}
            </Button>
          </TooltipTrigger>
          <TooltipContent>{label} view</TooltipContent>
        </Tooltip>
      ))}
    </div>
  );
  const controls = (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="outline" className="design-toolbar-button design-toolbar-icon" disabled={layout !== "list"}
            aria-label={allExpanded ? "Collapse all tasks" : "Expand all tasks"} onClick={onToggleExpanded}>
            <ListTree aria-hidden />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{allExpanded ? "Collapse all tasks" : "Expand all tasks"}</TooltipContent>
      </Tooltip>
      <div className="design-toolbar-filter"><IssueFiltersPopover {...filters} presentation="refreshed" buttonVariant="outline" iconOnly enableExternalObjectFilters={false} /></div>
    </>
  );
  const addTask = <Button className={workspace ? undefined : "design-toolbar-button design-new-task"} onClick={onNewTask}>
    <CirclePlus aria-hidden />{workspace ? "Add task" : "New Task"}
  </Button>;

  return workspace ? (
    <TaskWorkspaceToolbar
      label="Task list controls"
      heading={<TaskWorkspaceHeading title="Tasks" />}
      actions={addTask}
      search={search}
      views={<>{viewsMenu}{layoutControl}</>}
      controls={controls}
    />
  ) : (
    <div data-canonical-toolbar="tasks" className="design-page-toolbar" role="toolbar" aria-label="Task list controls">
      {viewsMenu}{search}{layoutControl}
      <div className="design-toolbar-actions">{controls}{addTask}</div>
    </div>
  );
}
