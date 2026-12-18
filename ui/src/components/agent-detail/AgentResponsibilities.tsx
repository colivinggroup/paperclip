import { useQuery } from "@tanstack/react-query";
import type { Agent } from "@paperclipai/shared";
import { goalsApi } from "@/api/goals";
import { QueryErrorState, useQueryView } from "@/components/QueryView";
import { StatusBadge } from "@/components/StatusBadge";
import { queryKeys } from "@/lib/queryKeys";
import { Link } from "@/lib/router";
import { AgentPanel } from "./AgentPanels";

export function AgentResponsibilities({ agent }: {
  agent: Pick<Agent, "id" | "companyId" | "capabilities">;
}) {
  const query = useQuery({
    queryKey: queryKeys.goals.list(agent.companyId),
    queryFn: () => goalsApi.list(agent.companyId),
  });
  const view = useQueryView(query);
  const goals = (view.data ?? [])
    .filter((goal) => goal.companyId === agent.companyId && goal.ownerAgentId === agent.id)
    .sort((a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id));

  return (
    <AgentPanel title="Job description and goals" aria-label="Job description and goals">
      <div className="grid min-w-0 gap-4 px-(--agent-detail-module-inset) pb-(--agent-detail-module-inset)">
        <p className="whitespace-pre-wrap break-words text-sm">
          {agent.capabilities?.trim() || "No job description yet."}
        </p>
        <div className="grid min-w-0 gap-2">
          <h4 className="text-sm font-semibold">Goals</h4>
          {view.kind === "error" ? (
            <QueryErrorState size="inline" error={view.error} action="load goals" onRetry={view.retry} retrying={view.isFetching} />
          ) : view.kind === "loading" || view.kind === "reconnecting" ? (
            <p role="status" className="text-sm text-muted-foreground">Loading goals…</p>
          ) : goals.length === 0 ? (
            <p className="text-sm text-muted-foreground">No goals assigned.</p>
          ) : (
            <ul className="divide-y divide-border">
              {goals.map((goal) => (
                <li key={goal.id} className="grid min-w-0 gap-2 py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link to={`/goals/${goal.id}`} className="min-w-0 break-words text-sm font-medium hover:underline">
                      {goal.title}
                    </Link>
                    <StatusBadge status={goal.status} />
                  </div>
                  {goal.description?.trim() && (
                    <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{goal.description.trim()}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </AgentPanel>
  );
}
