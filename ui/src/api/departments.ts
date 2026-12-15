import type { Department, DepartmentDirectory, DepartmentInput } from "@paperclipai/shared";
import { api } from "./client";

export const departmentsApi = {
  list: (companyId: string) => api.get<DepartmentDirectory>(`/companies/${companyId}/departments`),
  create: (companyId: string, department: DepartmentInput) =>
    api.post<Department>(`/companies/${companyId}/departments`, department),
  update: (companyId: string, id: string, revision: number, department: DepartmentInput) =>
    api.put<Department>(`/companies/${companyId}/departments/${id}`, { revision, department }),
};
