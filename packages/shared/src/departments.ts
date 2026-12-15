import { z } from "zod";

export const departmentInputSchema = z.strictObject({
  name: z.string().trim().min(1).max(100),
  managerUserId: z.string().min(1).max(255).nullable(),
  leadAgentId: z.string().uuid().nullable(),
  memberUserIds: z.array(z.string().min(1).max(255)).max(200),
  botAgentIds: z.array(z.string().uuid()).max(200),
}).refine((value) => value.leadAgentId !== null || value.botAgentIds.length === 0, {
  path: ["botAgentIds"],
  message: "Choose a department agent before adding bots.",
}).refine((value) => !value.leadAgentId || !value.botAgentIds.includes(value.leadAgentId), {
  path: ["botAgentIds"],
  message: "The department agent cannot also be a bot in this department.",
});

export const departmentUpdateSchema = z.strictObject({
  department: departmentInputSchema,
  revision: z.number().int().nonnegative().max(2147483646),
});

export type DepartmentInput = z.infer<typeof departmentInputSchema>;
export type Department = DepartmentInput & { id: string; revision: number; slug?: string };
export type DepartmentDirectory = {
  departments: Department[];
  canManage: boolean;
  defaultDepartmentId: string | null;
  reportDepartmentIds?: string[];
};

export type DepartmentReport = {
  people: Array<{
    userId: string;
    name: string;
    open: number;
    blocked: number;
    completed: number;
    timedCompletions: number;
    medianCycleHours: number | null;
  }>;
};

export const departmentProjectInputSchema = z.strictObject({
  name: z.string().trim().min(1).max(120),
  color: z.string().regex(/^#[0-9a-f]{6}$/i).nullable().default(null),
  visibility: z.enum(["open", "private"]).default("open"),
});

export const departmentProjectBatchSchema = z.strictObject({
  projects: z.array(departmentProjectInputSchema).min(1).max(30),
});

export const departmentProjectTemplateSchema = departmentProjectBatchSchema.extend({
  companyPrefix: z.string().min(1),
  departmentSlug: z.string().min(1),
  label: z.string().trim().min(1).max(60),
});

export type DepartmentProjectInput = z.input<typeof departmentProjectInputSchema>;
export type DepartmentProject = {
  id: string;
  name: string;
  color: string | null;
  visibility: "open" | "private";
};
export type DepartmentProjects = {
  projects: DepartmentProject[];
  canCreate: boolean;
  canCreateBatch: boolean;
};
