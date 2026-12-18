import type { Department, DepartmentDailyTaskAction, DepartmentDailyTasks, DepartmentDirectory, DepartmentInput, DepartmentProject, DepartmentProjectInput, DepartmentProjects, DepartmentReport } from "@paperclipai/shared";
import { api } from "./client";

export const departmentsApi = {
  list: (companyId: string) => api.get<DepartmentDirectory>(`/companies/${companyId}/departments`),
  report: (companyId: string, id: string, range: { from: string; through: string }, signal: AbortSignal) => {
    const query = new URLSearchParams();
    if (range.from) query.set("from", range.from);
    if (range.through) query.set("through", range.through);
    return api.get<DepartmentReport>(`/companies/${companyId}/departments/${id}/report?${query}`, { signal });
  },
  dailyTasks: (companyId: string, id: string, day: string, signal: AbortSignal) =>
    api.get<DepartmentDailyTasks>(`/companies/${companyId}/departments/${id}/daily-tasks${day ? `?day=${day}` : ""}`, { signal }),
  updateDailyTask: (companyId: string, id: string, action: DepartmentDailyTaskAction) =>
    api.post<void>(`/companies/${companyId}/departments/${id}/daily-tasks`, action),
  projects: (companyId: string, id: string, signal: AbortSignal) =>
    api.get<DepartmentProjects>(`/companies/${companyId}/departments/${id}/projects`, { signal }),
  createProject: (companyId: string, id: string, data: DepartmentProjectInput) =>
    api.post<DepartmentProject>(`/companies/${companyId}/departments/${id}/projects`, data),
  createProjectBatch: (companyId: string, id: string, projects: DepartmentProjectInput[]) =>
    api.post<{ projects: DepartmentProject[] }>(`/companies/${companyId}/departments/${id}/projects/batch`, { projects }),
  create: (companyId: string, department: DepartmentInput) =>
    api.post<Department>(`/companies/${companyId}/departments`, department),
  update: (companyId: string, id: string, revision: number, department: DepartmentInput) =>
    api.put<Department>(`/companies/${companyId}/departments/${id}`, { revision, department }),
};
