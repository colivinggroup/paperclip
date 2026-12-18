import { useQuery } from "@tanstack/react-query";
import { accessApi } from "../api/access";
import { agentsApi } from "../api/agents";
import { queryKeys } from "../lib/queryKeys";

export function useDepartmentRoster(companyId: string | null | undefined, options: {
  loadUsers: boolean;
  loadAgents: boolean;
}) {
  const users = useQuery({
    queryKey: queryKeys.access.companyUserDirectory(companyId!),
    queryFn: () => accessApi.listUserDirectory(companyId!),
    enabled: Boolean(companyId) && options.loadUsers,
  });
  const agents = useQuery({
    queryKey: queryKeys.agents.list(companyId!),
    queryFn: () => agentsApi.list(companyId!),
    enabled: Boolean(companyId) && options.loadAgents,
  });

  return { users, agents };
}

export function departmentMemberName(user: { name: string | null; email: string | null } | null) {
  return user?.name || user?.email || "Company member";
}
