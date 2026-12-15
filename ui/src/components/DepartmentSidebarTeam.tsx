import type { ComponentProps, ComponentType } from "react";
import type { Department } from "@paperclipai/shared";
import { useCompany } from "../context/CompanyContext";
import { departmentMemberName, useDepartmentRoster } from "../hooks/useDepartmentRoster";
import { agentRouteRef, cn } from "../lib/utils";
import { AgentAvatar } from "./AgentAvatar";
import { Identity } from "./Identity";
import { SidebarNavItem } from "./SidebarNavItem";
import { SidebarSection } from "./SidebarSection";

export function DepartmentSidebarTeam({
  department,
  item: Item = SidebarNavItem,
  itemClassName,
  agentDestination = "agents",
}: {
  department: Department;
  item?: ComponentType<Pick<ComponentProps<typeof SidebarNavItem>, "to" | "label" | "className" | "iconNode" | "trailing">>;
  itemClassName?: string;
  agentDestination?: "agents" | "chats";
}) {
  const { selectedCompanyId } = useCompany();
  const { users, agents } = useDepartmentRoster(selectedCompanyId);
  const managerId = department.managerUserId;
  const leadId = department.leadAgentId;
  const people = (users.data?.users ?? []).filter(({ principalId }) =>
    principalId === managerId || department.memberUserIds.includes(principalId));
  const activeAgents = (agents.data ?? []).filter(({ status }) => status !== "terminated");
  const lead = activeAgents.find(({ id }) => id === leadId);
  const bots = activeAgents.filter(({ id }) => id !== leadId && department.botAgentIds.includes(id));
  const sortedPeople = people.toSorted((a, b) =>
    Number(b.principalId === managerId) - Number(a.principalId === managerId)
      || departmentMemberName(a.user).localeCompare(departmentMemberName(b.user)));
  const visibleAgents = lead ? [lead, ...bots] : bots;
  const roleClassName = "shrink-0 text-(length:--text-nano) text-muted-foreground";

  return (
    <section aria-label={`${department.name} team`}>
      <SidebarSection label="Team">
        {sortedPeople.map(({ principalId, user }) => (
          <div key={principalId} className="mx-2 flex min-w-0 items-center justify-between gap-2 px-2 py-1.5">
            <Identity name={departmentMemberName(user)} avatarUrl={user?.image} size="xs" />
            {principalId === managerId && <span className={roleClassName}>Manager</span>}
          </div>
        ))}
        {visibleAgents.map((agent) => (
          <Item key={agent.id} label={agent.name} to={`/${agentDestination}/${encodeURIComponent(agentRouteRef(agent))}`}
            className={cn(itemClassName, lead && agent.id !== lead.id && "pl-6")}
            iconNode={<AgentAvatar agent={agent} size={16} />}
            trailing={agent.id === leadId ? <span className={roleClassName}>Agent</span> : undefined} />
        ))}
        {(users.isError || agents.isError) && <p className="px-4 py-1.5 text-xs text-muted-foreground">Some team members couldn’t be loaded.</p>}
        {!sortedPeople.length && !visibleAgents.length && !users.isError && !agents.isError && (
          <p className="px-4 py-1.5 text-xs text-muted-foreground">
            {users.isLoading || agents.isLoading ? "Loading team…" : "No team members to show."}
          </p>
        )}
      </SidebarSection>
    </section>
  );
}
