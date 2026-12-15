import { departmentProjects, departments, type Db } from "@paperclipai/db";
import type { DepartmentDirectory } from "@paperclipai/shared";
import { and, asc, eq, or, sql } from "drizzle-orm";
import { unprocessable } from "../errors.js";

/** Department placement does not confer visibility or permission to mutate a task. */
export async function assertDepartmentPlacement(db: Db, companyId: string, departmentId?: string | null) {
  if (!departmentId) return;
  const [department] = await db.select({ id: departments.id }).from(departments)
    .where(and(eq(departments.companyId, companyId), eq(departments.id, departmentId)));
  if (!department) throw unprocessable("Choose a department from this company.");
}


export function departmentMembership(userId: string) {
  return or(eq(departments.managerUserId, userId),
    sql`${departments.memberUserIds} @> ${JSON.stringify([userId])}::jsonb`)!;
}

export async function defaultDepartmentPlacement(db: Db, companyId: string, userId: string) {
  const rows = await db.select({ id: departments.id }).from(departments)
    .where(and(eq(departments.companyId, companyId), departmentMembership(userId))).limit(2);
  return rows.length === 1 ? rows[0]!.id : undefined;
}

export async function projectDepartmentPlacement(db: Db, companyId: string, projectId: string) {
  const [placement] = await db.select({ departmentId: departmentProjects.departmentId }).from(departmentProjects)
    .innerJoin(departments, eq(departmentProjects.departmentId, departments.id))
    .where(and(eq(departments.companyId, companyId), eq(departmentProjects.projectId, projectId)));
  return placement?.departmentId;
}

export async function loadDepartmentDirectory(db: Db, companyId: string, userId: string | undefined, canManage: boolean): Promise<DepartmentDirectory> {
  const membership = userId ? departmentMembership(userId) : sql`false`;
  const rows = await db.select({
    id: departments.id,
    name: departments.name,
    slug: departments.slug,
    managerUserId: departments.managerUserId,
    leadAgentId: departments.leadAgentId,
    memberUserIds: departments.memberUserIds,
    botAgentIds: departments.botAgentIds,
    revision: departments.revision,
    member: sql<boolean>`coalesce(${membership}, false)`,
  }).from(departments).where(and(eq(departments.companyId, companyId), canManage ? undefined : membership))
    .orderBy(asc(sql`lower(${departments.name})`), asc(departments.id));
  const own = rows.filter(({ member }) => member);
  return {
    departments: rows.map(({ member: _member, ...row }) => row),
    canManage,
    defaultDepartmentId: own.length === 1 ? own[0]!.id : null,
  };
}
