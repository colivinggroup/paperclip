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
export type Department = DepartmentInput & { id: string; revision: number };
export type DepartmentDirectory = {
  departments: Department[];
  canManage: boolean;
  defaultDepartmentId: string | null;
};
