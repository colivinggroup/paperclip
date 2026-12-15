import type { DepartmentDirectory } from "@paperclipai/shared";
import { useQuery } from "@tanstack/react-query";
import { departmentsApi } from "../api/departments";

export const departmentDirectoryKey = (companyId: string | null | undefined) =>
  ["companies", companyId, "departments"] as const;

export function useDepartments(companyId: string | null | undefined, enabled = true) {
  return useQuery({
    queryKey: departmentDirectoryKey(companyId),
    queryFn: () => departmentsApi.list(companyId!),
    enabled: Boolean(companyId) && enabled,
    staleTime: 30_000,
  });
}


export function departmentHomePath(directory: DepartmentDirectory | undefined) {
  if (!directory?.departments.length) return undefined;
  return directory.defaultDepartmentId ? `/departments/${directory.defaultDepartmentId}` : "/departments";
}
