import { useEffect, useId, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  DEPARTMENT_DAILY_TASKS_TIME_ZONE, type DepartmentDailyTask, type DepartmentDailyTaskAction, type DepartmentDailyTasks,
} from "@paperclipai/shared";
import { departmentsApi } from "@/api/departments";
import { describeError, isTransientError } from "@/api/errors";
import { Link } from "@/lib/router";
import { formatDuration } from "@/lib/issue-output";
import { issueUrl } from "@/lib/utils";
import { QueryErrorState } from "./QueryView";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card, CardContent, CardHeader } from "./ui/card";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";
import { NativeSelect } from "./ui/select";
import { Textarea } from "./ui/textarea";

type SaveAction = (action: DepartmentDailyTaskAction) => Promise<boolean>;

function DailyTaskNote({ kind, task, day, disabled, save }: {
  kind: "log" | "blocker";
  task: DepartmentDailyTask;
  day: string;
  disabled: boolean;
  save: SaveAction;
}) {
  const fieldId = useId();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [revision, setRevision] = useState(task.revision);
  const isLog = kind === "log";
  const label = isLog ? "Minutes worked" : "What do you need help with?";
  const show = (next: boolean) => {
    if (next) {
      setValue(isLog ? "" : task.blocker ?? "");
      setRevision(task.revision);
    }
    setOpen(next);
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    const target = { day, issueId: task.issueId, revision };
    const saved = await save(isLog
      ? { ...target, action: "log", minutes: Number(value) }
      : { ...target, action: "blocker", blocker: value.trim() || null });
    if (saved) setOpen(false);
  }

  return (
    <Popover open={open} onOpenChange={show}>
      <PopoverTrigger asChild>
        <Button size="sm" variant="outline" disabled={disabled || (isLog && Boolean(task.startedAt))}>
          {isLog ? "Log time" : task.blocker ? "Edit blocker" : "Add blocker"}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end">
        <form className="grid gap-3" onSubmit={(event) => void submit(event)}>
          <Label htmlFor={fieldId}>{label}</Label>
          {isLog ? (
            <Input id={fieldId} type="number" min={1} max={1500} step={1} required value={value}
              onChange={(event) => setValue(event.target.value)} />
          ) : (
            <Textarea id={fieldId} rows={3} maxLength={1000} value={value} onChange={(event) => setValue(event.target.value)} />
          )}
          {revision !== task.revision && (
            <p role="status" className="text-sm text-muted-foreground">This task changed. Close and reopen to use the latest values.</p>
          )}
          <Button size="sm" type="submit" disabled={disabled || revision !== task.revision || (isLog && Boolean(task.startedAt))}>
            {isLog ? "Save time" : !value.trim() && task.blocker ? "Clear blocker" : "Save blocker"}
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}

function secondsWorked(task: DepartmentDailyTask, now: number, end: number) {
  const active = task.startedAt ? Math.max(0, Math.floor((Math.min(now, end) - Date.parse(task.startedAt)) / 1000)) : 0;
  return Math.min(90000, task.loggedSeconds + active);
}

function DailyPlan({ data, pending, save }: { data: DepartmentDailyTasks; pending: boolean; save: SaveAction }) {
  const pickerId = useId();
  const [picked, setPicked] = useState("");
  const [now, setNow] = useState(Date.now);
  const end = Date.parse(data.dayEndsAt);
  const ticking = data.tasks.some((task) => task.startedAt) && data.day === data.today;
  useEffect(() => {
    if (!ticking) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [ticking]);
  const selected = data.available.some((task) => task.issueId === picked) ? picked : "";
  const alreadyRunning = data.tasks.some((task) => task.userId === data.userId && task.startedAt);

  return (
    <>
      {data.canEdit && data.day === data.today && (
        data.available.length ? (
          <form className="flex flex-wrap items-end gap-2" onSubmit={async (event) => {
            event.preventDefault();
            if (selected && await save({ action: "add", day: data.day, issueId: selected })) setPicked("");
          }}>
            <div className="grid min-w-0 grow gap-1">
              <Label htmlFor={pickerId}>Add a task assigned to you</Label>
              <NativeSelect id={pickerId} value={selected} onChange={(event) => setPicked(event.target.value)}>
                <option value="">Choose an Engineering project task</option>
                {data.available.map((task) => (
                  <option key={task.issueId} value={task.issueId}>{task.title} · {task.project}{task.identifier ? ` · ${task.identifier}` : ""}</option>
                ))}
              </NativeSelect>
            </div>
            <Button type="submit" size="sm" disabled={!selected || pending}>Add task</Button>
          </form>
        ) : <p className="text-sm text-muted-foreground">No other open Engineering project tasks are assigned to you.</p>
      )}
      {data.people.length === 0 && <p className="text-sm text-muted-foreground">No team members to show.</p>}
      {data.people.map((person) => {
        const tasks = data.tasks.filter((task) => task.userId === person.userId);
        const own = person.userId === data.userId;
        const blocked = (task: DepartmentDailyTask) => task.blockedDuringDay || Boolean(task.blocker);
        const seconds = tasks.reduce((sum, task) => sum + secondsWorked(task, now, end), 0);
        return (
          <section key={person.userId} aria-label={own ? "Your daily tasks" : `${person.name}’s daily tasks`} className="grid gap-2">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h3 className="text-sm font-semibold">{own && !data.teamView ? "My daily tasks" : person.name}</h3>
              <p className="flex flex-wrap gap-x-3 text-sm tabular-nums text-muted-foreground">
                <span>{formatDuration(seconds)} worked</span>
                <span>{tasks.filter((task) => task.completedAt).length} finished</span>
                <span>{tasks.filter(blocked).length} with blockers</span>
              </p>
            </div>
            {tasks.length ? (
              <ul className="divide-y rounded-md border">
                {tasks.map((task) => (
                  <li key={task.issueId} className="flex flex-wrap items-start justify-between gap-3 p-3">
                    <div className="grid min-w-0 gap-1">
                      <Link to={issueUrl({ id: task.issueId, identifier: task.identifier })} className="break-words text-sm font-medium hover:underline">
                        {task.identifier && <span className="mr-2 text-muted-foreground">{task.identifier}</span>}
                        {task.title}
                      </Link>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <span>{task.project}</span>
                        <span className="tabular-nums">{formatDuration(secondsWorked(task, now, end))}</span>
                        {task.completedAt && <Badge variant="secondary">Finished</Badge>}
                        {blocked(task) && <Badge variant="outline">{task.blocker || (data.day === data.today && task.status === "blocked") ? "Blocker" : "Blocker recorded"}</Badge>}
                        {task.startedAt && <Badge variant="secondary">{now < end ? "Timer running" : "Timer ended at midnight"}</Badge>}
                      </div>
                      {task.blocker && <p className="whitespace-pre-wrap break-words text-sm">{task.blocker}</p>}
                    </div>
                    {own && data.canEdit && (
                      <div className="flex flex-wrap gap-2">
                        {(task.startedAt || task.canStart) && (
                          <Button size="sm" variant="outline" disabled={pending || (!task.startedAt && alreadyRunning)}
                            onClick={() => void save({
                              action: task.startedAt ? "pause" : "start", day: data.day, issueId: task.issueId, revision: task.revision,
                            })}>
                            {task.startedAt ? "Stop timer" : "Start timer"}
                          </Button>
                        )}
                        <DailyTaskNote kind="log" task={task} day={data.day} disabled={pending} save={save} />
                        <DailyTaskNote kind="blocker" task={task} day={data.day} disabled={pending} save={save} />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-muted-foreground">No tasks added for this day.</p>}
          </section>
        );
      })}
    </>
  );
}

export function DepartmentDailyTasksPanel({ companyId, departmentId }: { companyId: string; departmentId: string }) {
  const headingId = useId();
  const dateId = useId();
  const [day, setDay] = useState("");
  const client = useQueryClient();
  const prefix = ["department-daily-tasks", companyId, departmentId];
  const query = useQuery({
    queryKey: [...prefix, day],
    queryFn: ({ signal }) => departmentsApi.dailyTasks(companyId, departmentId, day, signal),
    refetchInterval: 30_000,
  });
  const mutation = useMutation({
    mutationFn: (action: DepartmentDailyTaskAction) => departmentsApi.updateDailyTask(companyId, departmentId, action),
    onSettled: () => client.invalidateQueries({ queryKey: prefix }),
  });
  const data = query.error && !isTransientError(query.error) ? undefined : query.data;

  return (
    <Card role="region" aria-labelledby={headingId}>
      <CardHeader className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={headingId} className="text-base font-semibold">Today’s Tasks</h2>
        <div className="flex flex-wrap items-center gap-2">
          <Label htmlFor={dateId}>Date</Label>
          <Input id={dateId} className="w-auto" type="date" min="2000-01-01" max={data?.today} value={day || data?.day || ""}
            onChange={(event) => {
              mutation.reset();
              setDay(event.target.value);
            }} />
          {day && day !== data?.today && <Button variant="outline" size="sm" onClick={() => { mutation.reset(); setDay(""); }}>Today</Button>}
          <span className="text-xs text-muted-foreground">{DEPARTMENT_DAILY_TASKS_TIME_ZONE}</span>
        </div>
      </CardHeader>
      <CardContent className="grid gap-4">
        {mutation.error && <p role="alert" className="text-sm text-destructive">{describeError(mutation.error).body}</p>}
        {!data && query.error && <QueryErrorState size="inline" error={query.error} action="load daily tasks" onRetry={() => void query.refetch()} />}
        {query.isPending && <p role="status" className="text-sm text-muted-foreground">Loading daily tasks…</p>}
        {data && <DailyPlan key={data.day} data={data} pending={mutation.isPending} save={async (action) => {
          try {
            await mutation.mutateAsync(action);
            return true;
          } catch {
            return false;
          }
        }} />}
      </CardContent>
    </Card>
  );
}
