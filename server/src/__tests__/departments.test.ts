import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { activityLog, agents, authUsers, companies, companyMemberships, createDb, departments, issues, principalPermissionGrants, projects } from "@paperclipai/db";
import { departmentRoutes } from "../routes/departments.js";
import { errorHandler } from "../middleware/error-handler.js";
import { defaultDepartmentPlacement } from "../services/department-placement.js";
import { getEmbeddedPostgresTestSupport, startEmbeddedPostgresTestDatabase } from "./helpers/embedded-postgres.js";

const support = await getEmbeddedPostgresTestSupport();

(support.supported ? describe : describe.skip)("departments", () => {
  let database: Awaited<ReturnType<typeof startEmbeddedPostgresTestDatabase>>;
  let db: ReturnType<typeof createDb>;
  let app: express.Express;
  const companyId = randomUUID();
  const foreignCompanyId = randomUUID();
  const leadAgentId = randomUUID();
  const botAgentId = randomUUID();
  const foreignAgentId = randomUUID();
  const previewMemberId = randomUUID();
  const suspendedMemberId = randomUUID();
  const ownerMemberId = randomUUID();
  const foreignMemberId = randomUUID();
  const base = `/companies/${companyId}`;
  const path = `${base}/departments`;
  const initial = {
    name: "Operations",
    managerUserId: "manager",
    leadAgentId,
    memberUserIds: ["member"],
    botAgentIds: [botAgentId],
  };

  beforeAll(async () => {
    database = await startEmbeddedPostgresTestDatabase("paperclip-departments-");
    db = createDb(database.connectionString);
    await db.insert(companies).values([
      { id: companyId, name: "Department company", issuePrefix: "DPT" },
      { id: foreignCompanyId, name: "Other company", issuePrefix: "OTH" },
    ]);
    await db.insert(companyMemberships).values(["owner", "manager", "member", "outside"].map((principalId) => ({
      companyId, principalId, principalType: "user",
      ...(principalId === "owner" ? { id: ownerMemberId } : {}),
      membershipRole: principalId === "owner" ? "owner" : "operator",
    })));
    await db.insert(agents).values([
      { id: leadAgentId, companyId, name: "Operations agent" },
      { id: botAgentId, companyId, name: "Operations bot" },
      { id: foreignAgentId, companyId: foreignCompanyId, name: "Other agent" },
    ]);
    app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      if (req.get("x-actor") === "agent") {
        req.actor = { type: "agent", source: "agent_key", agentId: leadAgentId, companyId };
        return next();
      }
      req.actor = {
        type: "board", source: req.get("x-actor-source") === "board_key" ? "board_key" : "session", userId: req.get("x-actor") ?? "owner",
        companyIds: [companyId], isInstanceAdmin: false,
      };
      next();
    });
    const { issueRoutes } = await import("../routes/issues.js");
    const { accessRoutes } = await import("../routes/access.js");
    app.use(accessRoutes(db, {
      deploymentMode: "authenticated", deploymentExposure: "private",
      bindHost: "127.0.0.1", allowedHostnames: [],
    }));
    app.use(departmentRoutes(db));
    app.use(issueRoutes(db, {} as Parameters<typeof issueRoutes>[1]));
    app.use(errorHandler);
  }, 120_000);

  afterAll(async () => { await database?.cleanup(); });

  it("manages the roster with company boundaries and resolves a single department automatically", async () => {
    await request(app).post(path).set("x-actor", "member").send(initial).expect(403);
    await request(app).post(path).send({ ...initial, botAgentIds: [foreignAgentId] }).expect(422);
    await request(app).post(path).send({ ...initial, botAgentIds: [leadAgentId] }).expect(400);
    const { body: operations } = await request(app).post(path).send(initial).expect(201);
    expect(operations).toMatchObject({ ...initial, revision: 0 });
    await request(app).post(path).send({ ...initial, name: "operations" }).expect(409);
    const { body: finance } = await request(app).post(path)
      .send({ ...initial, name: "Finance", managerUserId: null, memberUserIds: [], botAgentIds: [], leadAgentId: null }).expect(201);

    const directory = (actor: string) => request(app).get(path).set("x-actor", actor).expect(200);
    await directory("member").expect(({ body }) => expect(body).toMatchObject({
      canManage: false, departments: [{ id: operations.id }], defaultDepartmentId: operations.id,
    }));
    await directory("manager").expect(({ body }) => expect(body.defaultDepartmentId).toBe(operations.id));
    await directory("outside").expect(({ body }) => expect(body.departments).toEqual([]));
    await request(app).get(`/companies/${foreignCompanyId}/departments`).expect(403);
    expect(await defaultDepartmentPlacement(db, companyId, "member")).toBe(operations.id);

    const edit = { department: { ...initial, name: "Finance", managerUserId: null, leadAgentId: null, botAgentIds: [] }, revision: 0 };
    await request(app).put(`${path}/${finance.id}`).send(edit).expect(200);
    await request(app).put(`${path}/${finance.id}`).send(edit).expect(409);
    await directory("member").expect(({ body }) => {
      expect(body.departments.map(({ name }: { name: string }) => name)).toEqual(["Finance", "Operations"]);
      expect(body.defaultDepartmentId).toBeNull();
    });
    expect(await defaultDepartmentPlacement(db, companyId, "member")).toBeUndefined();
    expect((await db.select().from(activityLog)).filter(({ entityType }) => entityType === "department"))
      .toHaveLength(3);

    const createTask = (title: string) => request(app).post(`${base}/issues`)
      .set("x-actor", "manager").send({ title, status: "backlog" }).expect(201);
    const { body: task } = await createTask("Assigned by department");
    expect(task.departmentId).toBe(operations.id);
    await request(app).post(`${base}/issues`)
      .send({ title: "Invalid department", status: "backlog", departmentId: randomUUID() }).expect(422);
    await db.insert(issues).values({ companyId, departmentId: finance.id, title: "Finance task" });
    const taskList = async (departmentId: string) =>
      (await request(app).get(`${base}/issues?departmentId=${departmentId}&view=compact`).expect(200)).body;
    expect(await taskList(operations.id)).toEqual([expect.objectContaining({ id: task.id, departmentId: operations.id })]);
    await request(app).patch(`/issues/${task.id}`).send({ departmentId: finance.id }).expect(200);
    expect(await taskList(operations.id)).toEqual([]);
    expect((await taskList(finance.id)).map(({ title }: { title: string }) => title).sort())
      .toEqual(["Assigned by department", "Finance task"]);
  }, 45_000);
  it("previews another active human's departments and shared tasks with the real viewer's authority", async () => {
    const createdAt = new Date();
    await db.insert(authUsers).values(["preview-member", "suspended-member", "foreign-member", "owner"].map((id) => ({
      id, name: id, email: `${id}@example.test`, createdAt, updatedAt: createdAt,
    })));
    await db.insert(companyMemberships).values([
      { id: previewMemberId, companyId, principalId: "preview-member", principalType: "user", membershipRole: "operator" },
      { id: suspendedMemberId, companyId, principalId: "suspended-member", principalType: "user", status: "suspended", membershipRole: "viewer" },
      { id: foreignMemberId, companyId: foreignCompanyId, principalId: "foreign-member", principalType: "user", membershipRole: "operator" },
    ]);
    await db.insert(principalPermissionGrants).values(["owner", "member"].map((principalId) => ({
      companyId, principalId, principalType: "user", permissionKey: "users:manage_permissions",
    })));
    const [own, other] = await db.insert(departments).values([
      { companyId, name: "Preview department", managerUserId: "preview-member", leadAgentId, botAgentIds: [botAgentId] },
      { companyId, name: "Separate department" },
    ]).returning();
    const [privateProject] = await db.insert(projects).values({ companyId, name: "Private project", visibility: "private" }).returning();
    await db.insert(issues).values([
      { companyId, departmentId: own!.id, title: "Member task", assigneeUserId: "preview-member" },
      { companyId, departmentId: own!.id, title: "Owner task", assigneeUserId: "owner" },
      { companyId, departmentId: own!.id, title: "Private task", assigneeUserId: "preview-member", visibility: "private" },
      { companyId, departmentId: own!.id, title: "Private project task", projectId: privateProject!.id },
      { companyId, departmentId: own!.id, title: "Hidden task", hiddenAt: createdAt },
      { companyId, departmentId: other!.id, title: "Another department task" },
    ]);

    const preview = (id = previewMemberId) => `${base}/members/${id}/preview`;
    await request(app).get(`${base}/members`).expect(200).expect(({ body }) => {
      expect(body.members).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: previewMemberId, canPreview: true }),
        expect.objectContaining({ id: ownerMemberId, canPreview: false }),
        expect.objectContaining({ id: suspendedMemberId, canPreview: false }),
      ]));
    });
    await request(app).get(preview()).set("x-actor", "member").expect(403);
    await request(app).get(preview()).set("x-actor", "agent").expect(403);
    await request(app).get(preview()).set("x-actor-source", "board_key").expect(403);
    await request(app).get(preview(ownerMemberId)).expect(404);
    await request(app).get(preview(suspendedMemberId)).expect(404);
    await request(app).get(preview(foreignMemberId)).expect(404);
    await request(app).get(`/companies/${foreignCompanyId}/members/${foreignMemberId}/preview`).expect(403);
    await request(app).get(preview()).query({ departmentId: other!.id }).expect(404);

    await request(app).get(preview()).expect(200).expect("Cache-Control", "no-store").expect(({ body }) => {
      expect(body).toMatchObject({
        member: { name: "preview-member", role: "operator" },
        selectedDepartmentId: own!.id,
        people: [{ id: "preview-member" }],
        agents: [{ id: leadAgentId }, { id: botAgentId }],
        directory: { departments: [{ id: own!.id }], defaultDepartmentId: own!.id },
      });
      expect(body.tasks.map(({ title }: { title: string }) => title).sort()).toEqual(["Member task", "Owner task"]);
    });
    for (const view of ["mine", "inbox"]) {
      await request(app).get(preview()).query({ view }).expect(200).expect(({ body }) => {
        expect(body.tasks).toEqual([expect.objectContaining({ title: "Member task" })]);
      });
    }

    await db.insert(departments).values({ companyId, name: "Second assignment", memberUserIds: ["preview-member"] });
    await request(app).get(preview()).expect(200).expect(({ body }) => {
      expect(body.directory.departments).toHaveLength(2);
      expect(body.selectedDepartmentId).toBeNull();
      expect(body.tasks).toEqual([]);
    });
    expect((await db.select().from(activityLog)).filter(({ action }) => action === "member.previewed")).toEqual(
      Array.from({ length: 4 }, () => expect.objectContaining({ actorId: "owner", entityId: previewMemberId })),
    );
  });

});
