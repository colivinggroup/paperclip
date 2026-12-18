import type { ReactNode } from "react";
import type { Agent } from "@paperclipai/shared";
import { agentUrl } from "@/lib/utils";
import { AgentAvatar } from "./AgentAvatar";
import { EntityRow } from "./EntityRow";
import { Identity } from "./Identity";

export type DepartmentPerson = { id: string; name: string; image?: string | null };
export type DepartmentWorker = { agent: Agent; roleLabel: string };

export function DepartmentRoster({ title, people = [], workers = [], managerId, status, emptyMessage }: {
  title: string;
  people?: readonly DepartmentPerson[];
  workers?: readonly DepartmentWorker[];
  managerId?: string | null;
  status?: ReactNode;
  emptyMessage: string;
}) {
  const entries = [
    ...people.map((person) => ({ id: person.id, name: person.name, person })),
    ...workers.map((worker) => ({ id: worker.agent.id, name: worker.agent.name, worker })),
  ].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

  return (
    <section aria-label={title} className="grid min-w-0 gap-3 rounded-xl border bg-card p-4 sm:p-5">
      <h2 className="text-base font-semibold">{title}</h2>
      {status}
      {entries.length ? (
        <ul className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {entries.map((entry) => (
            <li key={entry.id} className="min-w-0">
              {"worker" in entry ? (
                <EntityRow
                  to={`${agentUrl(entry.worker.agent)}/overview`}
                  title={entry.name}
                  subtitle={entry.worker.roleLabel}
                  leading={<AgentAvatar agent={entry.worker.agent} size={40} />}
                  className="h-full rounded-lg border px-3 py-2 last:border-b focus-visible:ring-2 focus-visible:ring-ring"
                  titleTextClassName="min-w-0 break-words font-medium"
                  subtitleClassName="break-words"
                />
              ) : (
                <div className="flex h-full min-w-0 items-center justify-between gap-2 rounded-lg border px-3 py-2">
                  <Identity name={entry.name} avatarUrl={entry.person.image} size="sm" />
                  {entry.id === managerId && <span className="shrink-0 text-xs text-muted-foreground">Manager</span>}
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : !status && <p className="text-sm text-muted-foreground">{emptyMessage}</p>}
    </section>
  );
}
