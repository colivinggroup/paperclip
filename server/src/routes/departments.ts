import { agents, companyMemberships, departments, type Db } from "@paperclipai/db";
import { departmentInputSchema, departmentUpdateSchema, isUuidLike, type DepartmentInput } from "@paperclipai/shared";
import { and, asc, eq, inArray, ne, sql } from "drizzle-orm";
import { Router, type Request } from "express";
import { conflict, forbidden, notFound, unprocessable } from "../errors.js";
import { validate } from "../middleware/validate.js";
import { persistActivity, publishActivity } from "../services/activity-log.js";
import { departmentMembership } from "../services/department-placement.js";
import { assertBoard, assertCompanyAccess, getActorInfo } from "./authz.js";

async function canManageDepartments(db: Db, req: Request, companyId: string) {
  const actor = req.actor;
  if (actor.type !== "board") return false;
  if (actor.source === "local_implicit" || actor.isInstanceAdmin) return true;
  if (!actor.userId) return false;
  const [membership] = await db.select({ role: companyMemberships.membershipRole }).from(companyMemberships)
    .where(and(eq(companyMemberships.companyId, companyId), eq(companyMemberships.principalId, actor.userId),
      eq(companyMemberships.principalType, "user"), eq(companyMemberships.status, "active")));
  return membership?.role === "owner" || membership?.role === "admin";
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
  if (!await canManageDepartments(db, req, companyId)) throw forbidden("A company administrator must manage departments.");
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
    const canManage = await canManageDepartments(db, req, companyId);
    const userId = req.actor.type === "board" ? req.actor.userId : undefined;
    const membership = userId ? departmentMembership(userId) : sql`false`;
    const rows = await db.select({
      id: departments.id,
      name: departments.name,
      managerUserId: departments.managerUserId,
      leadAgentId: departments.leadAgentId,
      memberUserIds: departments.memberUserIds,
      botAgentIds: departments.botAgentIds,
      revision: departments.revision,
      member: sql<boolean>`coalesce(${membership}, false)`,
    }).from(departments).where(and(eq(departments.companyId, companyId), canManage ? undefined : membership))
      .orderBy(asc(sql`lower(${departments.name})`), asc(departments.id));
    const own = rows.filter(({ member }) => member);
    res.json({
      departments: rows.map(({ member: _member, ...row }) => row),
      canManage,
      defaultDepartmentId: own.length === 1 ? own[0]!.id : null,
    });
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
