import { departmentProjects, projectAccessMembers, projects, type Db } from "@paperclipai/db";
import type { DepartmentProject } from "@paperclipai/shared";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { conflict } from "../errors.js";
import { persistActivity, publishActivity } from "./activity-log.js";
import { ensureProjectAccessMember, projectService } from "./projects.js";

const projectFields = {
  id: projects.id,
  name: projects.name,
  color: projects.color,
  visibility: sql<DepartmentProject["visibility"]>`${projects.visibility}`,
};

export async function listDepartmentProjects(db: Db, companyId: string, departmentId: string, viewerId: string) {
  return db.select(projectFields).from(departmentProjects)
    .innerJoin(projects, eq(departmentProjects.projectId, projects.id))
    .where(and(
      eq(departmentProjects.departmentId, departmentId),
      eq(projects.companyId, companyId),
      isNull(projects.archivedAt),
      sql`(${projects.visibility} = 'open' or exists (
        select 1 from ${projectAccessMembers} m
        where m.company_id = ${projects.companyId} and m.project_id = ${projects.id}
          and m.subject_type = 'user' and m.subject_id = ${viewerId}
      ))`,
    ))
    .orderBy(asc(sql`lower(${projects.name})`), asc(projects.id));
}

type NewDepartmentProject = Pick<DepartmentProject, "name" | "color" | "visibility">;

export async function createDepartmentProjects(
  db: Db,
  companyId: string,
  departmentId: string,
  actorId: string,
  inputs: readonly NewDepartmentProject[],
  { skipExisting }: { skipExisting: boolean },
) {
  const pending = await db.transaction(async (tx) => {
    // Serialize imports and individual additions so retries cannot duplicate a project.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`department-projects:${companyId}`}, 0))`);
    const existing = await tx.select({ ...projectFields, initialName: departmentProjects.initialName }).from(departmentProjects)
      .innerJoin(projects, eq(departmentProjects.projectId, projects.id))
      .where(and(eq(departmentProjects.departmentId, departmentId), eq(projects.companyId, companyId)));
    const matchesName = (candidate: typeof existing[number], name: string) =>
      candidate.name.toLowerCase() === name.toLowerCase() || candidate.initialName.toLowerCase() === name.toLowerCase();
    const service = projectService(tx as unknown as Db);
    const created = [];
    for (const input of inputs) {
      const duplicate = existing.some((candidate) => matchesName(candidate, input.name)
        && (!skipExisting || input.visibility === "open" || candidate.visibility === "private"));
      if (duplicate) {
        if (skipExisting) continue;
        throw conflict("This department already has a project with that name.");
      }
      const result = await service.create(companyId, {
        ...input,
        status: "planned",
        privacyOwnerUserId: input.visibility === "private" ? actorId : null,
      }, { userId: actorId });
      await tx.insert(departmentProjects).values({ departmentId, projectId: result.id, initialName: input.name });
      if (input.visibility === "private") {
        await ensureProjectAccessMember(tx as unknown as Db, {
          companyId, projectId: result.id, subjectType: "user", subjectId: actorId,
        });
      }
      const { publication } = await persistActivity(tx as unknown as Db, {
        companyId, actorId, actorType: "user", action: "project.created",
        entityType: "project", entityId: result.id, details: { departmentId, name: result.name },
      });
      const summary: DepartmentProject = { ...input, id: result.id, name: result.name };
      created.push({ summary, publication });
      existing.push({ ...summary, initialName: input.name });
    }
    return created;
  });
  for (const { publication } of pending) publishActivity(publication);
  return pending.map(({ summary }) => summary);
}
