import {
  authUsers, companyMemberships, departmentDailyTasks, departmentProjects, issues, projects, type Db,
} from "@paperclipai/db";
import {
  DEPARTMENT_DAILY_TASKS_TIME_ZONE, type DepartmentDailyTaskAction, type DepartmentDailyTasks,
  type DepartmentDailyTaskIssue, type IssueStatus,
} from "@paperclipai/shared";
import { and, asc, eq, inArray, isNull, notInArray, or, sql } from "drizzle-orm";
import { badRequest, conflict, notFound } from "../errors.js";
import { persistActivity, publishActivity } from "./activity-log.js";
import { issueReadSqlCondition, type AuthorizationActor } from "./authorization.js";
import { visibleIssueCondition } from "./issue-visibility.js";

export interface DepartmentDailyTasksAccess {
  companyId: string;
  departmentId: string;
  userId: string;
  team: string[];
  teamView: boolean;
  canEdit: boolean;
  actor: AuthorizationActor;
}

const issueFields = {
  issueId: issues.id,
  identifier: issues.identifier,
  title: issues.title,
  status: issues.status,
  project: sql<string>`coalesce(${projects.name}, 'Former project')`,
};
const closedStatuses = ["done", "cancelled"];
const dayFormatter = new Intl.DateTimeFormat("sv-SE", {
  timeZone: DEPARTMENT_DAILY_TASKS_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
});

export function dailyTasksDate(now: Date) {
  return dayFormatter.format(now);
}

function dayEnd(day: string) {
  return sql`(${day}::date + 1)::timestamp AT TIME ZONE ${DEPARTMENT_DAILY_TASKS_TIME_ZONE}`;
}

function taskLocation(access: DepartmentDailyTasksAccess) {
  return and(
    eq(projects.companyId, access.companyId),
    isNull(projects.archivedAt),
    eq(departmentProjects.departmentId, access.departmentId),
  );
}

function issueScope(access: DepartmentDailyTasksAccess) {
  return and(eq(issues.companyId, access.companyId), eq(issues.scope, "board"), visibleIssueCondition());
}

function issueSummary(row: { issueId: string; identifier: string | null; title: string; status: string; project: string }): DepartmentDailyTaskIssue {
  return { ...row, status: row.status as IssueStatus };
}

export function runningDailyTaskSeconds(startedAt: Date | null, now: Date, endsAt: Date) {
  return startedAt ? Math.max(0, Math.floor((Math.min(now.getTime(), endsAt.getTime()) - startedAt.getTime()) / 1000)) : 0;
}

export async function loadDepartmentDailyTasks(db: Db, access: DepartmentDailyTasksAccess, day?: string): Promise<DepartmentDailyTasks> {
  const { companyId, departmentId, userId, team, teamView, canEdit, actor } = access;
  const today = dailyTasksDate(new Date());
  day ??= today;
  if (day > today) throw badRequest("Choose today or an earlier date.");
  const canAdd = canEdit && day === today;
  const readCondition = await issueReadSqlCondition(db, actor);
  const [people, entries, available, [clock]] = await Promise.all([
    db.select({
      userId: companyMemberships.principalId,
      name: sql<string>`coalesce(nullif(${authUsers.name}, ''), 'Company member')`,
    }).from(companyMemberships).leftJoin(authUsers, eq(authUsers.id, companyMemberships.principalId))
      .where(and(
        eq(companyMemberships.companyId, companyId), eq(companyMemberships.principalType, "user"),
        eq(companyMemberships.status, "active"),
        inArray(companyMemberships.principalId, teamView ? [...new Set([...team, userId])] : [userId]),
      )).orderBy(asc(authUsers.name), asc(companyMemberships.principalId)),
    db.select({
      ...issueFields,
      userId: departmentDailyTasks.userId,
      startedAt: departmentDailyTasks.startedAt,
      completedAt: departmentDailyTasks.completedAt,
      blocker: departmentDailyTasks.blocker,
      blockedDuringDay: departmentDailyTasks.blockedDuringDay,
      loggedSeconds: departmentDailyTasks.loggedSeconds,
      revision: departmentDailyTasks.revision,
      canStart: sql<boolean>`coalesce(${taskLocation(access)} AND ${issues.assigneeUserId} = ${userId}
        AND ${issues.status} NOT IN ('done', 'cancelled'), false)`,
    }).from(departmentDailyTasks)
      .innerJoin(issues, eq(issues.id, departmentDailyTasks.issueId))
      .leftJoin(projects, eq(projects.id, issues.projectId))
      .leftJoin(departmentProjects, eq(departmentProjects.projectId, projects.id))
      .innerJoin(companyMemberships, and(
        eq(companyMemberships.companyId, companyId), eq(companyMemberships.principalType, "user"),
        eq(companyMemberships.status, "active"), eq(companyMemberships.principalId, departmentDailyTasks.userId),
      ))
      .where(and(
        eq(departmentDailyTasks.companyId, companyId), eq(departmentDailyTasks.departmentId, departmentId),
        eq(departmentDailyTasks.day, day), issueScope(access), readCondition,
        or(
          eq(departmentDailyTasks.userId, userId),
          teamView ? and(
            inArray(departmentDailyTasks.userId, team), eq(issues.visibility, "open"),
            or(isNull(projects.id), eq(projects.visibility, "open")),
          ) : undefined,
        ),
      )).orderBy(asc(issues.title), asc(issues.id)),
    canAdd ? db.select(issueFields).from(issues)
      .innerJoin(projects, eq(projects.id, issues.projectId))
      .innerJoin(departmentProjects, eq(departmentProjects.projectId, projects.id))
      .leftJoin(departmentDailyTasks, and(
        eq(departmentDailyTasks.companyId, companyId), eq(departmentDailyTasks.departmentId, departmentId),
        eq(departmentDailyTasks.day, day), eq(departmentDailyTasks.userId, userId), eq(departmentDailyTasks.issueId, issues.id),
      ))
      .where(and(
        issueScope(access), readCondition, taskLocation(access), eq(issues.assigneeUserId, userId),
        notInArray(issues.status, closedStatuses), isNull(departmentDailyTasks.issueId),
      )).orderBy(asc(issues.title), asc(issues.id)) : [],
    db.select({ end: sql<string>`to_char((${dayEnd(day)}) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')` })
      .from(sql`(select 1) as clock`),
  ]);
  const peopleIds = new Set(people.map(({ userId }) => userId));
  return {
    day, today, dayEndsAt: clock!.end, teamView, userId, canEdit, people,
    tasks: entries.filter((entry) => peopleIds.has(entry.userId)).map((entry) => ({
      ...entry, status: entry.status as IssueStatus, canStart: canAdd && entry.canStart,
      startedAt: entry.startedAt?.toISOString() ?? null, completedAt: entry.completedAt?.toISOString() ?? null,
    })),
    available: available.map(issueSummary),
  };
}

export async function updateDepartmentDailyTask(db: Db, access: DepartmentDailyTasksAccess, input: DepartmentDailyTaskAction) {
  const { companyId, departmentId, userId, actor } = access;
  const key = { companyId, departmentId, day: input.day, userId, issueId: input.issueId };
  const where = and(
    eq(departmentDailyTasks.companyId, companyId), eq(departmentDailyTasks.departmentId, departmentId),
    eq(departmentDailyTasks.day, input.day), eq(departmentDailyTasks.userId, userId),
    eq(departmentDailyTasks.issueId, input.issueId),
  );
  const publication = await db.transaction(async (tx) => {
    const now = new Date();
    const today = dailyTasksDate(now);
    if (input.day > today) throw badRequest("Choose today or an earlier date.");
    const needsActiveAssignment = input.action === "add" || input.action === "start";
    if (needsActiveAssignment && input.day !== today) throw badRequest("Add tasks and start timers on today’s plan.");

    // Lock the issue first so a completion cannot race the daily task insert or timer.
    const [task] = await tx.select({ id: issues.id, status: issues.status }).from(issues)
      .leftJoin(projects, eq(projects.id, issues.projectId))
      .leftJoin(departmentProjects, eq(departmentProjects.projectId, projects.id))
      .where(and(
        eq(issues.id, input.issueId), issueScope(access), await issueReadSqlCondition(tx, actor),
        needsActiveAssignment ? and(taskLocation(access), eq(issues.assigneeUserId, userId),
          notInArray(issues.status, closedStatuses)) : undefined,
      )).for("share", { of: issues });
    if (!task) throw notFound("This task is unavailable for your daily plan.");

    if (input.action === "add") {
      const [added] = await tx.insert(departmentDailyTasks).values({ ...key, blockedDuringDay: task.status === "blocked" }).onConflictDoNothing().returning({ id: departmentDailyTasks.issueId });
      if (!added) return null;
    } else {
      const [entry] = await tx.select().from(departmentDailyTasks).where(where).for("update");
      if (!entry) throw notFound("This task is not on your daily plan.");
      if (entry.revision !== input.revision) throw conflict("The daily task changed. Review the latest values and try again.");
      const changes: Partial<typeof departmentDailyTasks.$inferInsert> = { revision: entry.revision + 1 };
      switch (input.action) {
        case "start": {
          if (entry.startedAt) return null;
          if (entry.loggedSeconds >= 90000) throw badRequest("The maximum time for this task has been logged.");
          changes.startedAt = now;
          break;
        }
        case "pause": {
          if (!entry.startedAt) return null;
          const [clock] = await tx.select({
            end: sql<string>`to_char((${dayEnd(input.day)}) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`,
          }).from(sql`(select 1) as clock`);
          changes.loggedSeconds = Math.min(90000, entry.loggedSeconds + runningDailyTaskSeconds(entry.startedAt, now, new Date(clock!.end)));
          changes.startedAt = null;
          break;
        }
        case "log":
          if (entry.startedAt) throw conflict("Pause this timer before logging time manually.");
          changes.loggedSeconds = entry.loggedSeconds + input.minutes * 60;
          if (changes.loggedSeconds > 90000) throw badRequest("The maximum time for one task is 25 hours per day.");
          break;
        case "blocker":
          changes.blocker = input.blocker || null;
          changes.blockedDuringDay = entry.blockedDuringDay || Boolean(input.blocker);
          break;
      }
      await tx.update(departmentDailyTasks).set(changes).where(where);
    }

    const activity = await persistActivity(tx as unknown as Db, {
      companyId, actorType: "user", actorId: userId, action: `department.daily_task.${input.action}`,
      entityType: "issue", entityId: input.issueId, details: { departmentId, day: input.day },
    });
    return activity.publication;
  }).catch((error: unknown) => {
    const failure = error as { constraint_name?: string; cause?: { constraint_name?: string } };
    if ((failure.cause ?? failure).constraint_name === "department_daily_tasks_timer_uq") {
      throw conflict("Pause your running timer before starting another.");
    }
    throw error;
  });
  if (publication) publishActivity(publication);
}
