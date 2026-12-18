import { Identity } from "./Identity";

export function DepartmentAgentRoster({ agents, leadAgentId }: {
  agents: readonly { id: string; name: string }[];
  leadAgentId: string | null;
}) {
  const sorted = agents.toSorted((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

  return (
    <section aria-label="Agents and bots" className="grid min-w-0 gap-3 rounded-xl border bg-card p-4 sm:p-5">
      <h2 className="text-base font-semibold">Agents and bots</h2>
      {sorted.length ? (
        <ul className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {sorted.map(({ id, name }) => (
            <li key={id} className="flex min-w-0 items-center justify-between gap-2 rounded-lg border px-3 py-2">
              <Identity name={name} size="sm" />
              {id === leadAgentId && <span className="shrink-0 text-xs text-muted-foreground">Lead</span>}
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-muted-foreground">No agents or bots to show.</p>}
    </section>
  );
}
