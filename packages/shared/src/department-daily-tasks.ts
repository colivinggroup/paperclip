import { z } from "zod";
import type { IssueStatus } from "./constants.js";

export const DEPARTMENT_DAILY_TASKS_SLUG = "engineering";
export const DEPARTMENT_DAILY_TASKS_TIME_ZONE = "Europe/Oslo";

const dailyTaskTarget = {
  day: z.iso.date().refine((day) => day >= "2000-01-01"),
  issueId: z.uuid(),
};
const dailyTaskUpdate = {
  ...dailyTaskTarget,
  revision: z.number().int().nonnegative(),
};
export const departmentDailyTaskActionSchema = z.discriminatedUnion("action", [
  z.strictObject({ ...dailyTaskTarget, action: z.literal("add") }),
  z.strictObject({ ...dailyTaskUpdate, action: z.literal("start") }),
  z.strictObject({ ...dailyTaskUpdate, action: z.literal("pause") }),
  z.strictObject({ ...dailyTaskUpdate, action: z.literal("log"), minutes: z.number().int().min(1).max(1500) }),
  z.strictObject({ ...dailyTaskUpdate, action: z.literal("blocker"), blocker: z.string().trim().max(1000).nullable() }),
]);
export type DepartmentDailyTaskAction = z.infer<typeof departmentDailyTaskActionSchema>;

export interface DepartmentDailyTaskIssue {
  issueId: string;
  identifier: string | null;
  title: string;
  project: string;
  status: IssueStatus;
}

export interface DepartmentDailyTask extends DepartmentDailyTaskIssue {
  userId: string;
  revision: number;
  loggedSeconds: number;
  startedAt: string | null;
  completedAt: string | null;
  blocker: string | null;
  blockedDuringDay: boolean;
  canStart: boolean;
}

export interface DepartmentDailyTasks {
  day: string;
  today: string;
  dayEndsAt: string;
  teamView: boolean;
  userId: string;
  canEdit: boolean;
  people: { userId: string; name: string }[];
  tasks: DepartmentDailyTask[];
  available: DepartmentDailyTaskIssue[];
}
