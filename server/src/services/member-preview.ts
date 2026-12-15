import { agents, authUsers, companyMemberships, issues, projects, type Db } from "@paperclipai/db";
import { and, asc, desc, eq, inArray, isNull, ne, or } from "drizzle-orm";
import { notFound } from "../errors.js";
import { issueReadSqlCondition } from "./authorization.js";
import { normalizeHumanRole } from "./company-member-roles.js";
import { loadDepartmentDirectory } from "./department-placement.js";
import { touchedByUserCondition } from "./issue-participation.js";
import { inboxVisibleForUserCondition } from "./issues.js";

const taskLimit = 100;

export async function loadMemberPreview(db: Db, input: {
  companyId: string;
  memberId: string;
  viewerId: string;
  departmentId?: string;
  view: "all" | "inbox" | "mine";
}) {
  const { companyId, memberId, viewerId, departmentId, view } = input;
  const [member] = await db.select({
    id: authUsers.id,
    name: authUsers.name,
    role: companyMemberships.membershipRole,
  }).from(companyMemberships).innerJoin(authUsers, eq(authUsers.id, companyMemberships.principalId))
    .where(and(
      eq(companyMemberships.companyId, companyId),
      eq(companyMemberships.id, memberId),
      eq(companyMemberships.principalType, "user"),
      eq(companyMemberships.status, "active"),
      ne(companyMemberships.principalId, viewerId),
    ));
  if (!member) throw notFound("Active member not found.");

  const role = member.role ? normalizeHumanRole(member.role) : null;
  const canManage = role === "owner" || role === "admin";
  const directory = await loadDepartmentDirectory(db, companyId, member.id, canManage);
  const selectedDepartment = departmentId
    ? directory.departments.find(({ id }) => id === departmentId)
    : directory.departments.find(({ id }) => id === directory.defaultDepartmentId);
  if (departmentId && !selectedDepartment) throw notFound("Department unavailable to this member.");

  const userIds = selectedDepartment
    ? [selectedDepartment.managerUserId, ...selectedDepartment.memberUserIds].filter((id): id is string => Boolean(id))
    : [];
  const agentIds = selectedDepartment
    ? [selectedDepartment.leadAgentId, ...selectedDepartment.botAgentIds].filter((id): id is string => Boolean(id))
    : [];
  const showTasks = Boolean(selectedDepartment || directory.departments.length === 0);
  const [viewerCanRead, memberCanRead] = showTasks ? await Promise.all([
    issueReadSqlCondition(db, { type: "board", userId: viewerId, ignoreInstanceAdmin: true }),
    issueReadSqlCondition(db, { type: "board", userId: member.id, ignoreInstanceAdmin: true }),
  ]) : [];
  const [people, teamAgents, rows] = await Promise.all([
    userIds.length ? db.select({ id: authUsers.id, name: authUsers.name, image: authUsers.image }).from(authUsers)
      .innerJoin(companyMemberships, and(
        eq(companyMemberships.principalId, authUsers.id),
        eq(companyMemberships.companyId, companyId),
        eq(companyMemberships.principalType, "user"),
        eq(companyMemberships.status, "active"),
      ))
      .where(inArray(authUsers.id, userIds)).orderBy(asc(authUsers.name)) : [],
    agentIds.length ? db.select({ id: agents.id, name: agents.name }).from(agents)
      .where(and(eq(agents.companyId, companyId), inArray(agents.id, agentIds), ne(agents.status, "terminated")))
      .orderBy(asc(agents.name)) : [],
    showTasks
      ? db.select({ id: issues.id, identifier: issues.identifier, title: issues.title, status: issues.status })
        .from(issues)
        .leftJoin(projects, and(eq(projects.id, issues.projectId), eq(projects.companyId, companyId)))
        // Preview only shared board task summaries. Never read a private project,
        // personal project, channel, conversation, or inherited private task.
        .where(and(
          eq(issues.companyId, companyId),
          viewerCanRead,
          memberCanRead,
          selectedDepartment ? eq(issues.departmentId, selectedDepartment.id) : isNull(issues.departmentId),
          eq(issues.visibility, "open"),
          eq(issues.scope, "board"),
          isNull(issues.privacyRootIssueId),
          isNull(issues.privacyParentIssueId),
          isNull(issues.channelId),
          isNull(issues.conversationAgentId),
          isNull(issues.hiddenAt),
          or(isNull(issues.projectId), and(
            eq(projects.visibility, "open"),
            isNull(projects.personalOwnerUserId),
          )),
          view === "mine" ? eq(issues.assigneeUserId, member.id) : undefined,
          view === "inbox" ? and(touchedByUserCondition(companyId, member.id), inboxVisibleForUserCondition(companyId, member.id)) : undefined,
        ))
        .orderBy(desc(issues.updatedAt), asc(issues.id)).limit(taskLimit + 1)
      : [],
  ]);

  return {
    member: { name: member.name, role },
    directory,
    selectedDepartmentId: selectedDepartment?.id ?? null,
    people,
    agents: teamAgents,
    tasks: rows.slice(0, taskLimit),
    hasMoreTasks: rows.length > taskLimit,
  };
}
