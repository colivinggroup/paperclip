import type { Department } from "@paperclipai/shared";
import { ArrowUpRight, Building2 } from "lucide-react";
import { Link } from "../lib/router";

export function DepartmentCards({ departments, basePath = "/departments" }: {
  departments: Department[];
  basePath?: string;
}) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Departments">
      {departments.map(({ id, name, memberUserIds, managerUserId, leadAgentId, botAgentIds }) => {
        const peopleCount = memberUserIds.length + Number(Boolean(managerUserId));
        const agentCount = botAgentIds.length + Number(Boolean(leadAgentId));
        return (
          <li key={id}>
            <Link to={`${basePath}/${id}/inbox`} className="flex h-full flex-col gap-3 rounded-lg border bg-card p-5 text-card-foreground hover:bg-accent">
              <span className="flex items-center justify-between">
                <Building2 className="size-5" aria-hidden />
                <ArrowUpRight className="size-4 text-muted-foreground" aria-hidden />
              </span>
              <strong className="text-base">{name}</strong>
              <span className="text-sm text-muted-foreground">
                {peopleCount} {peopleCount === 1 ? "person" : "people"} · {agentCount} {agentCount === 1 ? "agent" : "agents"}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
