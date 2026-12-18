import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { AGENT_ROLE_LABELS, type Agent } from "@paperclipai/shared";
import { agentsApi } from "@/api/agents";
import { queryKeys } from "@/lib/queryKeys";
import { DepartmentRoster, type DepartmentPerson, type DepartmentWorker } from "./DepartmentRoster";
import { QueryErrorState, useQueryView } from "./QueryView";

function rosterType(agent: Agent) {
  const roster = agent.metadata?.colivingRoster;
  return roster && typeof roster === "object" && "type" in roster ? roster.type : undefined;
}

export function DepartmentDashboardRosters({ companyId, agentIds, leadAgentId, people, managerId, peopleStatus }: {
  companyId: string;
  agentIds: readonly string[];
  leadAgentId: string | null;
  people: readonly DepartmentPerson[];
  managerId: string | null;
  peopleStatus?: ReactNode;
}) {
  const query = useQuery({
    queryKey: queryKeys.agents.list(companyId),
    queryFn: () => agentsApi.list(companyId),
    enabled: agentIds.length > 0,
  });
  const view = useQueryView(query);
  const ids = new Set(agentIds);
  const agents: DepartmentWorker[] = [];
  const bots: DepartmentWorker[] = [];
  for (const agent of view.data ?? []) {
    if (agent.companyId !== companyId || !ids.has(agent.id) || agent.status === "terminated") continue;
    const type = rosterType(agent);
    const title = agent.title?.trim();
    // Older profiles may only identify a bot through its name or job title.
    const bot = agent.id !== leadAgentId
      && (type === "bot" || (!type && [title, agent.name.trim()].some((label) => label && /\bbot$/i.test(label))));
    const fallback = bot ? "Bot" : type === "specialist" ? "Specialist agent" : AGENT_ROLE_LABELS[agent.role];
    (bot ? bots : agents).push({ agent, roleLabel: title && title !== agent.name ? title : fallback });
  }

  const agentStatus = ids.size === 0 ? null : view.kind === "error" ? (
    <QueryErrorState size="inline" error={view.error} action="load department agents" onRetry={view.retry} retrying={view.isFetching} />
  ) : view.kind === "loading" || view.kind === "reconnecting" ? (
    <p role="status" className="text-sm text-muted-foreground">Loading department agents…</p>
  ) : null;

  return (
    <>
      <DepartmentRoster
        title="Team" people={people} workers={agents} managerId={managerId}
        status={peopleStatus || agentStatus} emptyMessage="No team members to show."
      />
      <DepartmentRoster title="Bots" workers={bots} status={agentStatus} emptyMessage="No bots to show." />
    </>
  );
}
