import { DEPARTMENT_DAILY_TASKS_SLUG, departmentDailyTaskActionSchema } from "@paperclipai/shared";
import { agents, companyMemberships, departments, type Db } from "@paperclipai/db";
import { departmentInputSchema, departmentProjectBatchSchema, departmentProjectInputSchema, departmentUpdateSchema, isUuidLike, type DepartmentInput } from "@paperclipai/shared";
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { Router, type Request } from "express";
import { z } from "zod";
import { badRequest, conflict, forbidden, notFound, unprocessable } from "../errors.js";
import { validate } from "../middleware/validate.js";
import { persistActivity, publishActivity } from "../services/activity-log.js";
import { loadDepartmentDailyTasks, updateDepartmentDailyTask } from "../services/department-daily-tasks.js";
import { loadDepartmentReport } from "../services/department-report.js";
import { createDepartmentProjects, listDepartmentProjects } from "../services/department-projects.js";
import { loadDepartmentDirectory } from "../services/department-placement.js";
import { assertBoard, assertCompanyAccess, getActorInfo } from "./authz.js";

const reportRangeSchema = z.strictObject({
  from: z.iso.date().optional(),
  through: z.iso.date().optional(),
}).refine(({ from, through }) => !from || !through || from <= through);

async function departmentMembershipRole(db: Db, req: Request, companyId: string) {
  const actor = req.actor;
  if (actor.type !== "board" || !actor.userId) return undefined;
  if (actor.source === "local_implicit") return "owner";
  const [membership] = await db.select({ role: companyMemberships.membershipRole }).from(companyMemberships)
    .where(and(eq(companyMemberships.companyId, companyId), eq(companyMemberships.principalId, actor.userId),
      eq(companyMemberships.principalType, "user"), eq(companyMemberships.status, "active")));
  return membership?.role;
}

async function departmentDailyTasksAccess(db: Db, req: Request, companyId: string, id: string) {
  assertBoard(req);
  assertCompanyAccess(req, companyId);
  const role = await departmentMembershipRole(db, req, companyId);
  const actor = req.actor;
  if (!role || actor.type !== "board" || !actor.userId) throw forbidden("Daily tasks require an active membership.");
  if (!isUuidLike(id)) throw notFound("Daily tasks are unavailable.");
  const [department] = await db.select().from(departments).where(and(
    eq(departments.companyId, companyId), eq(departments.id, id), eq(departments.slug, DEPARTMENT_DAILY_TASKS_SLUG),
  ));
  if (!department) throw notFound("Daily tasks are unavailable.");
  const team = [...new Set([...department.memberUserIds, ...(department.managerUserId ? [department.managerUserId] : [])])];
  const onTeam = team.includes(actor.userId);
  if (!onTeam && role !== "owner") throw notFound("Daily tasks are unavailable.");
  return {
    companyId, departmentId: id, userId: actor.userId, actor, team,
    teamView: role === "owner" || department.managerUserId === actor.userId, canEdit: onTeam && role !== "viewer",
  };
}

async function departmentProjectAccess(db: Db, req: Request, companyId: string, id: string) {
  assertBoard(req);
  assertCompanyAccess(req, companyId);
  const role = await departmentMembershipRole(db, req, companyId);
  if (!role || req.actor.type !== "board" || !req.actor.userId) throw forbidden("Department projects require an active membership.");
  if (!isUuidLike(id)) throw notFound("Department not found");
  const actorId = req.actor.userId;
  const [department] = await db.select().from(departments)
    .where(and(eq(departments.companyId, companyId), eq(departments.id, id)));
  if (!department || (role !== "owner" && department.managerUserId !== actorId && !department.memberUserIds.includes(actorId))) {
    throw notFound("Department not found");
  }
  return {
    actorId,
    canCreate: role !== "viewer",
    canCreateBatch: role === "owner",
  };
}

async function validateRoster(db: Db, companyId: string, input: DepartmentInput) {
  const memberUserIds = [...new Set(input.memberUserIds)].filter((id) => id !== input.managerUserId);
  const botAgentIds = [...new Set(input.botAgentIds)];
  const humanIds = input.managerUserId ? [...memberUserIds, input.managerUserId] : memberUserIds;
  const agentIds = input.leadAgentId ? [...botAgentIds, input.leadAgentId] : botAgentIds;
  const [humans, availableAgents] = await Promise.all([
    humanIds.length ? db.select({ id: companyMemberships.principalId }).from(companyMemberships)
      .where(and(eq(companyMemberships.companyId, companyId), eq(companyMemberships.principalType, "user"),
        eq(companyMemberships.status, "active"), inArray(companyMemberships.principalId, humanIds))) : [],
    agentIds.length ? db.select({ id: agents.id }).from(agents)
      .where(and(eq(agents.companyId, companyId), ne(agents.status, "terminated"), inArray(agents.id, agentIds))) : [],
  ]);
  if (humans.length !== humanIds.length || availableAgents.length !== agentIds.length) {
    throw unprocessable("Choose active company members and agents from this company.");
  }
  return { ...input, memberUserIds, botAgentIds };
}

async function assertManage(db: Db, req: Request, companyId: string) {
  assertBoard(req);
  assertCompanyAccess(req, companyId);
  if (await departmentMembershipRole(db, req, companyId) !== "owner") throw forbidden("Only a company owner can manage departments.");
}

function nameConflict(error: unknown): never {
  const failure = error as { code?: string; constraint_name?: string; cause?: { code?: string; constraint_name?: string } };
  const dbError = failure?.cause ?? failure;
  if (dbError?.code === "23505" && dbError.constraint_name === "departments_company_name_uq") {
    throw conflict("A department already has that name.");
  }
  throw error;
}

export function departmentRoutes(db: Db) {
  const router = Router();
  router.get("/companies/:companyId/departments", async (req, res) => {
    const companyId = req.params.companyId as string;
    assertBoard(req);
    assertCompanyAccess(req, companyId);
    const role = await departmentMembershipRole(db, req, companyId);
    const canManage = role === "owner";
    const userId = req.actor.type === "board" ? req.actor.userId : undefined;
    const directory = await loadDepartmentDirectory(db, companyId, userId, canManage);
    const reportDepartmentIds = role && userId
      ? directory.departments.filter((department) => canManage || department.managerUserId === userId).map(({ id }) => id)
      : [];
    res.json({ ...directory, reportDepartmentIds });
  });

  router.get("/companies/:companyId/departments/:id/report", async (req, res) => {
    const { companyId, id } = req.params as { companyId: string; id: string };
    assertBoard(req);
    assertCompanyAccess(req, companyId);
    res.setHeader("Cache-Control", "no-store");
    const role = await departmentMembershipRole(db, req, companyId);
    if (!role || req.actor.type !== "board" || !req.actor.userId) throw forbidden("Department reports require an active membership.");
    if (!isUuidLike(id)) throw notFound("Department not found");
    const [department] = await db.select({
      id: departments.id,
      managerUserId: departments.managerUserId,
      memberUserIds: departments.memberUserIds,
    }).from(departments).where(and(eq(departments.companyId, companyId), eq(departments.id, id)));
    if (!department || (role !== "owner" && department.managerUserId !== req.actor.userId)) {
      throw notFound("Department report not found.");
    }
    const range = reportRangeSchema.safeParse(req.query);
    if (!range.success) throw badRequest("Choose a valid report date range.");
    res.json(await loadDepartmentReport(db, req.actor, companyId, department, range.data));
  });

  router.get("/companies/:companyId/departments/:id/daily-tasks", async (req, res) => {
    const { companyId, id } = req.params as { companyId: string; id: string };
    const access = await departmentDailyTasksAccess(db, req, companyId, id);
    const range = z.strictObject({ day: z.iso.date().refine((day) => day >= "2000-01-01").optional() }).safeParse(req.query);
    if (!range.success) throw badRequest("Choose a valid date.");
    res.setHeader("Cache-Control", "no-store");
    res.json(await loadDepartmentDailyTasks(db, access, range.data.day));
  });

  router.post("/companies/:companyId/departments/:id/daily-tasks", validate(departmentDailyTaskActionSchema), async (req, res) => {
    const { companyId, id } = req.params as { companyId: string; id: string };
    const access = await departmentDailyTasksAccess(db, req, companyId, id);
    if (!access.canEdit) throw forbidden("Only Engineering team members with edit access can update their daily tasks.");
    await updateDepartmentDailyTask(db, access, req.body);
    res.status(204).end();
  });

  router.get("/companies/:companyId/departments/:id/projects", async (req, res) => {
    const { companyId, id } = req.params as { companyId: string; id: string };
    const { actorId, canCreate, canCreateBatch } = await departmentProjectAccess(db, req, companyId, id);
    res.setHeader("Cache-Control", "no-store");
    res.json({ projects: await listDepartmentProjects(db, companyId, id, actorId), canCreate, canCreateBatch });
  });

  router.post("/companies/:companyId/departments/:id/projects", validate(departmentProjectInputSchema), async (req, res) => {
    const { companyId, id } = req.params as { companyId: string; id: string };
    const { actorId, canCreate } = await departmentProjectAccess(db, req, companyId, id);
    if (!canCreate) throw forbidden("Your department membership does not allow you to create projects.");
    const [created] = await createDepartmentProjects(db, companyId, id, actorId, [req.body], { skipExisting: false });
    res.status(201).json(created);
  });

  router.post("/companies/:companyId/departments/:id/projects/batch", validate(departmentProjectBatchSchema), async (req, res) => {
    const { companyId, id } = req.params as { companyId: string; id: string };
    const { actorId, canCreateBatch } = await departmentProjectAccess(db, req, companyId, id);
    if (!canCreateBatch) throw forbidden("Only a company owner can add a batch of department projects.");
    res.json({ projects: await createDepartmentProjects(db, companyId, id, actorId, req.body.projects, { skipExisting: true }) });
  });

  router.post("/companies/:companyId/departments", validate(departmentInputSchema), async (req, res) => {
    const companyId = req.params.companyId as string;
    await assertManage(db, req, companyId);
    const input = await validateRoster(db, companyId, req.body);
    const actor = getActorInfo(req);
    const { department, publication } = await db.transaction(async (tx) => {
      const [department] = await tx.insert(departments).values({ ...input, companyId }).returning();
      const { publication } = await persistActivity(tx as unknown as Db, {
        companyId, actorType: actor.actorType, actorId: actor.actorId,
        action: "department.created", entityType: "department", entityId: department!.id,
      });
      return { department, publication };
    }).catch(nameConflict);
    publishActivity(publication);
    res.status(201).json(department);
  });

  router.put("/companies/:companyId/departments/:id", validate(departmentUpdateSchema), async (req, res) => {
    const companyId = req.params.companyId as string;
    const id = req.params.id as string;
    await assertManage(db, req, companyId);
    if (!isUuidLike(id)) throw notFound("Department not found");
    const where = and(eq(departments.companyId, companyId), eq(departments.id, id));
    const input = await validateRoster(db, companyId, req.body.department);
    const actor = getActorInfo(req);
    const { department, publication } = await db.transaction(async (tx) => {
      const [department] = await tx.update(departments)
        .set({ ...input, revision: sql`${departments.revision} + 1`, updatedAt: new Date() })
        .where(and(where, eq(departments.revision, req.body.revision))).returning();
      if (!department) {
        const [exists] = await tx.select({ id: departments.id }).from(departments).where(where);
        if (!exists) throw notFound("Department not found");
        throw conflict("This department was changed. Reload before saving your changes.");
      }
      const { publication } = await persistActivity(tx as unknown as Db, {
        companyId, actorType: actor.actorType, actorId: actor.actorId,
        action: "department.updated", entityType: "department", entityId: department.id,
      });
      return { department, publication };
    }).catch(nameConflict);
    publishActivity(publication);
    res.json(department);
  });
  return router;
}
