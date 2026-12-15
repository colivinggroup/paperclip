import { useQuery } from "@tanstack/react-query";
import { departmentsApi } from "@/api/departments";

export const departmentProjectsKey = (companyId: string | null, departmentId?: string) =>
  ["department-projects", companyId, departmentId] as const;

export function useDepartmentProjects(companyId: string | null, departmentId?: string) {
  return useQuery({
    queryKey: departmentProjectsKey(companyId, departmentId),
    queryFn: ({ signal }) => departmentsApi.projects(companyId!, departmentId!, signal),
    enabled: Boolean(companyId && departmentId),
    staleTime: 30_000,
  });
}
