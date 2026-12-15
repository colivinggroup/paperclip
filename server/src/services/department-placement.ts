import { departments, type Db } from "@paperclipai/db";
import { and, eq, or, sql } from "drizzle-orm";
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
