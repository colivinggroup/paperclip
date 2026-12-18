import { useQuery } from "@tanstack/react-query";
import { AGENT_ROLE_LABELS, type Agent } from "@paperclipai/shared";
import { agentsApi } from "@/api/agents";
import { queryKeys } from "@/lib/queryKeys";
import { agentUrl } from "@/lib/utils";
import { AgentAvatar } from "./AgentAvatar";
import { EntityRow } from "./EntityRow";
import { QueryErrorState, useQueryView } from "./QueryView";

function profileRole(agent: Agent) {
  const title = agent.title?.trim();
  if (title && title !== agent.name) return title;
  const roster = agent.metadata?.colivingRoster;
  const type = roster && typeof roster === "object" && "type" in roster ? roster.type : null;
  if (type === "bot") return "Bot";
  if (type === "specialist") return "Specialist agent";
  return AGENT_ROLE_LABELS[agent.role];
}

export function DepartmentAgentRoster({ companyId, agentIds }: {
  companyId: string;
  agentIds: readonly string[];
}) {
  const query = useQuery({
    queryKey: queryKeys.agents.list(companyId),
    queryFn: () => agentsApi.list(companyId),
    enabled: agentIds.length > 0,
  });
  const view = useQueryView(query);
  const ids = new Set(agentIds);
  const agents = (view.data ?? [])
    .filter((agent) => agent.companyId === companyId && ids.has(agent.id) && agent.status !== "terminated")
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

  return (
    <section aria-label="Agents and bots" className="grid min-w-0 gap-3 rounded-xl border bg-card p-4 sm:p-5">
      <h2 className="text-base font-semibold">Agents and bots</h2>
      {ids.size === 0 ? <p className="text-sm text-muted-foreground">No agents or bots to show.</p>
        : view.kind === "error" ? (
          <QueryErrorState size="inline" error={view.error} action="load department agents" onRetry={view.retry} retrying={view.isFetching} />
        ) : view.kind === "loading" || view.kind === "reconnecting" ? (
          <p role="status" className="text-sm text-muted-foreground">Loading department agents…</p>
        ) : agents.length > 0 ? (
          <ul className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {agents.map((agent) => (
              <li key={agent.id} className="min-w-0">
                <EntityRow
                  to={`${agentUrl(agent)}/overview`}
                  title={agent.name}
                  subtitle={profileRole(agent)}
                  leading={<AgentAvatar agent={agent} size={40} />}
                  className="h-full rounded-lg border px-3 py-2 last:border-b focus-visible:ring-2 focus-visible:ring-ring"
                  titleTextClassName="min-w-0 break-words font-medium"
                  subtitleClassName="break-words"
                />
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground">No agents or bots to show.</p>}
    </section>
  );
}
