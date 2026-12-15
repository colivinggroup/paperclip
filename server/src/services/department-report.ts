import { authUsers, companyMemberships, issues, projects, type Db } from "@paperclipai/db";
import type { Department, DepartmentReport } from "@paperclipai/shared";
import { and, asc, eq, gte, inArray, isNull, notInArray, or, sql } from "drizzle-orm";
import { issueReadSqlCondition, type AuthorizationActor } from "./authorization.js";
import { visibleIssueCondition } from "./issue-visibility.js";

export async function loadDepartmentReport(
  db: Db,
  actor: AuthorizationActor,
  companyId: string,
  department: Pick<Department, "id" | "managerUserId" | "memberUserIds">,
  range: { from?: string; through?: string },
): Promise<DepartmentReport> {
  const team = [...new Set([...department.memberUserIds, ...(department.managerUserId ? [department.managerUserId] : [])])];
  if (!team.length) return { people: [] };

  const completedInRange = and(
    eq(issues.status, "done"),
    range.from ? gte(issues.completedAt, new Date(range.from)) : undefined,
    range.through ? sql`${issues.completedAt} < (${range.through}::date + 1)::timestamp AT TIME ZONE 'UTC'` : undefined,
    sql`${issues.completedAt} IS NOT NULL`,
  );
  const timed = and(completedInRange, sql`${issues.startedAt} <= ${issues.completedAt}`);
  const readCondition = await issueReadSqlCondition(db, actor);
  const teamWork = db.select({
    userId: issues.assigneeUserId,
    open: sql<number>`count(*) filter (where ${notInArray(issues.status, ["done", "cancelled"])})::int`.as("open"),
    blocked: sql<number>`count(*) filter (where ${eq(issues.status, "blocked")})::int`.as("blocked"),
    completed: sql<number>`count(*) filter (where ${completedInRange})::int`.as("completed"),
    timedCompletions: sql<number>`count(*) filter (where ${timed})::int`.as("timed_completions"),
    medianCycleHours: sql<number | null>`percentile_cont(0.5) within group (
      order by extract(epoch from (${issues.completedAt} - ${issues.startedAt})) / 3600
    ) filter (where ${timed})`.as("median_cycle_hours"),
  }).from(issues).leftJoin(projects, eq(issues.projectId, projects.id))
    .where(and(
      eq(issues.companyId, companyId),
      eq(issues.departmentId, department.id),
      eq(issues.scope, "board"),
      eq(issues.visibility, "open"),
      or(isNull(issues.projectId), eq(projects.visibility, "open")),
      inArray(issues.assigneeUserId, team),
      visibleIssueCondition(),
      readCondition,
    ))
    .groupBy(issues.assigneeUserId).as("team_work");

  const people = await db.select({
    userId: companyMemberships.principalId,
    name: sql<string>`coalesce(nullif(${authUsers.name}, ''), 'Unnamed member')`,
    open: sql<number>`coalesce(${teamWork.open}, 0)`,
    blocked: sql<number>`coalesce(${teamWork.blocked}, 0)`,
    completed: sql<number>`coalesce(${teamWork.completed}, 0)`,
    timedCompletions: sql<number>`coalesce(${teamWork.timedCompletions}, 0)`,
    medianCycleHours: teamWork.medianCycleHours,
  }).from(companyMemberships)
    .leftJoin(authUsers, eq(companyMemberships.principalId, authUsers.id))
    .leftJoin(teamWork, eq(companyMemberships.principalId, teamWork.userId))
    .where(and(
      eq(companyMemberships.companyId, companyId),
      eq(companyMemberships.principalType, "user"),
      eq(companyMemberships.status, "active"),
      inArray(companyMemberships.principalId, team),
    ))
    .orderBy(asc(authUsers.name), asc(companyMemberships.principalId));
  return { people };
}
