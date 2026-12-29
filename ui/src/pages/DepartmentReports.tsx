import { useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChartNoAxesCombined } from "lucide-react";
import type { Department, DepartmentReport } from "@paperclipai/shared";
import { departmentsApi } from "@/api/departments";
import { isTransientError } from "@/api/errors";
import { QueryErrorState } from "@/components/QueryView";
import { WorkspacePageHeader } from "@/components/TaskWorkspaceToolbar";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/select";

type Person = DepartmentReport["people"][number];
const sortOptions = {
  name: "Person",
  open: "Most open",
  completed: "Most completed",
  cycle: "Shortest median cycle",
} as const;
type Sort = keyof typeof sortOptions;
const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });

function defaultRange() {
  const end = new Date();
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 29);
  return { from: start.toISOString().slice(0, 10), through: end.toISOString().slice(0, 10) };
}

function comparePeople(sort: Sort, a: Person, b: Person) {
  const byName = () => a.name.localeCompare(b.name) || a.userId.localeCompare(b.userId);
  if (sort === "name") return byName();
  if (sort === "cycle") {
    const aHours = a.medianCycleHours ?? Number.MAX_VALUE;
    const bHours = b.medianCycleHours ?? Number.MAX_VALUE;
    return aHours - bHours || byName();
  }
  return b[sort] - a[sort] || byName();
}

export function DepartmentReports({ companyId, department }: { companyId: string; department: Department }) {
  const fromId = useId();
  const throughId = useId();
  const [range, setRange] = useState(defaultRange);
  const [sort, setSort] = useState<Sort>("name");
  const invalidRange = Boolean(range.from && range.through && range.from > range.through);
  const query = useQuery({
    queryKey: ["department-report", companyId, department.id, range.from, range.through],
    queryFn: ({ signal }) => departmentsApi.report(companyId, department.id, range, signal),
    enabled: !invalidRange,
    gcTime: 0,
  });
  const people = query.error && !isTransientError(query.error) ? undefined : query.data?.people;
  const totals = people?.reduce(({ open, blocked, completed }, person) => ({
    open: open + person.open, blocked: blocked + person.blocked, completed: completed + person.completed,
  }), { open: 0, blocked: 0, completed: 0 });

  return (
    <div className="grid min-w-0 gap-4">
      <WorkspacePageHeader title="Reports" context={department.name} icon={ChartNoAxesCombined} />
      <section aria-label="Report date range" className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <label htmlFor={fromId} className="text-sm font-medium">Completed from</label>
          <Input id={fromId} type="date" value={range.from} max={range.through || undefined}
            onChange={(event) => setRange({ ...range, from: event.target.value })} />
        </div>
        <div className="grid gap-1.5">
          <label htmlFor={throughId} className="text-sm font-medium">Completed through</label>
          <Input id={throughId} type="date" value={range.through} min={range.from || undefined}
            onChange={(event) => setRange({ ...range, through: event.target.value })} />
        </div>
        {invalidRange
          ? <p role="alert" className="text-sm text-destructive sm:col-span-2">Choose an end date on or after the start date.</p>
          : <p className="text-sm text-muted-foreground sm:col-span-2">Dates apply to completions in UTC. Open and blocked counts show the current workload.</p>}
      </section>
      {!invalidRange && (people && totals ? (
          <>
            <dl className="grid gap-3 sm:grid-cols-3">
              {([
                ["Open tasks", totals.open],
                ["Blocked tasks", totals.blocked],
                ["Completed in range", totals.completed],
              ] as const).map(([label, count]) => (
                <div className="grid gap-2 rounded-xl border bg-card p-4" key={label}>
                  <dt className="text-sm text-muted-foreground">{label}</dt>
                  <dd className="text-2xl font-semibold tabular-nums">{number.format(count)}</dd>
                </div>
              ))}
            </dl>
            <section aria-label="Work by person" className="min-w-0 overflow-hidden rounded-xl border bg-card">
              <div className="flex flex-wrap items-center justify-between gap-2 p-4">
                <h2 className="font-semibold">Work by person</h2>
                {people.length > 1 && (
                  <label className="flex items-center gap-2 whitespace-nowrap text-sm">
                    Sort by
                    <NativeSelect value={sort} onChange={(event) => setSort(event.target.value as Sort)}>
                      {Object.entries(sortOptions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </NativeSelect>
                  </label>
                )}
              </div>
              {people.length === 0 ? <p className="px-4 pb-4 text-sm text-muted-foreground">This department has no active team members.</p> : (
                <>
                  <div className="overflow-x-auto">
                    <table aria-label="Team task metrics" className="w-full min-w-max text-sm">
                      <thead className="border-y text-left text-muted-foreground">
                        <tr>
                          <th scope="col" className="px-4 py-2 font-medium">Person</th>
                          {["Open", "Blocked", "Completed", "Median cycle", "Timed tasks"].map((label) => (
                            <th key={label} scope="col" className="px-4 py-2 text-right font-medium">{label}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {[...people].sort((a, b) => comparePeople(sort, a, b)).map((person) => (
                          <tr key={person.userId}>
                            <th scope="row" className="px-4 py-3 text-left font-medium">{person.name}</th>
                            <td className="px-4 py-3 text-right tabular-nums">{number.format(person.open)}</td>
                            <td className="px-4 py-3 text-right tabular-nums">{number.format(person.blocked)}</td>
                            <td className="px-4 py-3 text-right tabular-nums">{number.format(person.completed)}</td>
                            <td className="px-4 py-3 text-right tabular-nums">{person.medianCycleHours === null ? "—" : `${number.format(person.medianCycleHours)} h`}</td>
                            <td className="px-4 py-3 text-right tabular-nums">{number.format(person.timedCompletions)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="border-t p-4 text-sm text-muted-foreground">
                    Shared department tasks count toward their current assignee. Median cycle is the time from start to completion for tasks with both timestamps.
                  </p>
                </>
              )}
            </section>
          </>
        ) : query.error ? <QueryErrorState error={query.error} action="load reports" onRetry={() => void query.refetch()} retrying={query.isFetching} />
          : <p role="status" className="text-sm text-muted-foreground">Loading reports…</p>)}
    </div>
  );
}
