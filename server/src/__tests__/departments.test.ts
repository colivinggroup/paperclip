import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { activityLog, agents, authUsers, companies, companyMemberships, createDb, departmentDailyTasks, departmentProjects, departments, issues, principalPermissionGrants, projects } from "@paperclipai/db";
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
    await db.insert(companyMemberships).values(["owner", "manager", "member", "outside", "admin"].map((principalId) => ({
      companyId, principalId, principalType: "user",
      ...(principalId === "owner" ? { id: ownerMemberId } : {}),
      membershipRole: principalId === "owner" ? "owner" : principalId === "admin" ? "admin" : "operator",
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
    for (const actor of ["manager", "member", "admin"]) {
      await request(app).post(path).set("x-actor", actor).send(initial).expect(403);
    }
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
    await directory("owner").expect(({ body }) => expect(body.canManage).toBe(true));
    await directory("manager").expect(({ body }) => expect(body).toMatchObject({
      canManage: false, defaultDepartmentId: operations.id,
    }));
    await directory("admin").expect(({ body }) => expect(body.canManage).toBe(false));
    await directory("outside").expect(({ body }) => expect(body.departments).toEqual([]));
    await request(app).get(`/companies/${foreignCompanyId}/departments`).expect(403);
    expect(await defaultDepartmentPlacement(db, companyId, "member")).toBe(operations.id);

    const edit = { department: { ...initial, name: "Finance", managerUserId: null, leadAgentId: null, botAgentIds: [] }, revision: 0 };
    for (const actor of ["manager", "member", "admin"]) {
      await request(app).put(`${path}/${operations.id}`).set("x-actor", actor)
        .send({ department: initial, revision: operations.revision }).expect(403);
    }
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
  it("creates department projects and adds a project batch once without creating tasks", async () => {
    const [engineering, other] = await db.insert(departments).values([
      { companyId, name: "Engineering", managerUserId: "manager", memberUserIds: ["member"] },
      { companyId, name: "Support" },
    ]).returning();
    // A native company project with the same name must stay in place.
    await db.insert(projects).values({ companyId, name: "Bugs" });
    const departmentPath = `${path}/${engineering!.id}/projects`;
    const batch = { projects: [
      { name: "Backlog" }, { name: "Bugs" }, { name: "Private handoff", visibility: "private" },
    ] };
    await request(app).post(`${departmentPath}/batch`).set("x-actor", "manager").send(batch).expect(403);
    await request(app).post(`${path}/${other!.id}/projects/batch`).set("x-actor", "member").send(batch).expect(404);
    await request(app).post(`${departmentPath}/batch`).send({ projects: [] }).expect(400);
    await request(app).get(departmentPath).set("x-actor", "outside").expect(404);
    await request(app).post(departmentPath).set("x-actor", "outside").send({ name: "Unrelated" }).expect(404);
    const before = await db.select({ id: issues.id }).from(issues);
    const seeded = await request(app).post(`${departmentPath}/batch`).send(batch).expect(200);
    expect(seeded.body.projects).toHaveLength(3);
    expect(seeded.body.projects).toContainEqual(expect.objectContaining({ name: "Bugs 2", visibility: "open" }));
    expect(seeded.body.projects).toContainEqual(expect.objectContaining({ name: "Private handoff", visibility: "private" }));
    await request(app).post(`${departmentPath}/batch`).send(batch).expect(200, { projects: [] });
    expect(await db.select({ id: issues.id }).from(issues)).toHaveLength(before.length);
    await request(app).get(departmentPath).set("x-actor", "member").expect(200).expect(({ body }) => {
      expect(body.projects).toHaveLength(2);
      expect(body.projects.map(({ name }: { name: string }) => name)).not.toContain("Private handoff");
      expect(body.canCreate).toBe(true);
    });
    const { body: project } = await request(app).post(departmentPath).set("x-actor", "member")
      .send({ name: "  Reliability  " }).expect(201);
    expect(project).toMatchObject({ name: "Reliability", visibility: "open" });
    await request(app).post(departmentPath).send({ name: "reliability" }).expect(409);
    const { body: issue } = await request(app).post(`${base}/issues`)
      .send({ title: "Follow-up in the new project", projectId: project.id, status: "todo" }).expect(201);
    expect(issue).toMatchObject({ projectId: project.id, departmentId: engineering!.id });
  }, 30_000);

  it("limits reports to the company owner and assigned manager and aggregates shared team work", async () => {
    const [reportDepartment, otherDepartment] = await db.insert(departments).values([
      { companyId, name: "Reporting team", managerUserId: "manager", memberUserIds: ["member", "outside"] },
      { companyId, name: "Reporting elsewhere", managerUserId: "admin" },
    ]).returning();
    await db.insert(authUsers).values([
      { id: "member", name: "Team member", email: "department-member@example.test" },
      { id: "manager", name: "Team manager", email: "department-manager@example.test" },
    ].map((user) => ({ ...user, createdAt: new Date(), updatedAt: new Date() })));
    const [privateProject] = await db.insert(projects).values({ companyId, name: "Private project", visibility: "private" }).returning();
    const task = { companyId, departmentId: reportDepartment!.id, assigneeUserId: "member" };
    await db.insert(issues).values([
      { ...task, title: "Open", status: "in_progress" },
      { ...task, title: "Blocked", status: "blocked" },
      { ...task, title: "Cancelled", status: "cancelled" },
      { ...task, title: "Timed 1", status: "done", startedAt: new Date("2026-12-01T00:00Z"), completedAt: new Date("2026-12-01T02:00Z") },
      { ...task, title: "Timed 2", status: "done", startedAt: new Date("2026-12-02T17:59Z"), completedAt: new Date("2026-12-02T23:59Z") },
      { ...task, title: "Untimed", status: "done", completedAt: new Date("2026-12-02T12:00Z") },
      { ...task, title: "Outside range", status: "done", completedAt: new Date("2026-12-03T00:00Z") },
      { ...task, title: "Private task", visibility: "private" },
      { ...task, title: "Private project task", projectId: privateProject!.id },
      { ...task, title: "Another department", departmentId: otherDepartment!.id },
      { ...task, title: "Unassigned", assigneeUserId: null },
    ]);
    const endpoint = `${path}/${reportDepartment!.id}/report`;
    for (const actor of ["owner", "manager"]) {
      await request(app).get(endpoint).set("x-actor", actor).query({ from: "2026-12-01", through: "2026-12-02" })
        .expect(200).expect("Cache-Control", "no-store").expect(({ body }) => {
          expect(body.people).toHaveLength(3);
          expect(body.people.find(({ userId }: { userId: string }) => userId === "member")).toEqual({
            userId: "member", name: "Team member", open: 2, blocked: 1, completed: 3,
            timedCompletions: 2, medianCycleHours: 4,
          });
          expect(body.people.find(({ userId }: { userId: string }) => userId === "manager")).toMatchObject({
            open: 0, completed: 0, timedCompletions: 0, medianCycleHours: null,
          });
        });
      await request(app).get(path).set("x-actor", actor).expect(200)
        .expect(({ body }) => expect(body.reportDepartmentIds).toContain(reportDepartment!.id));
    }
    for (const actor of ["member", "outside", "admin"]) {
      await request(app).get(endpoint).set("x-actor", actor).expect(404);
      await request(app).get(path).set("x-actor", actor).expect(200)
        .expect(({ body }) => expect(body.reportDepartmentIds).not.toContain(reportDepartment!.id));
    }
    await request(app).get(`${path}/${otherDepartment!.id}/report`).set("x-actor", "manager").expect(404);
    await request(app).get(endpoint).set("x-actor", "agent").expect(403);
    await request(app).get(endpoint).set("x-actor", "not-an-active-member").expect(403);
    await request(app).get(endpoint).query({ from: "2026-02-30" }).expect(400);
    await request(app).get(endpoint).query({ from: "2026-12-03", through: "2026-12-01" }).expect(400);
  });

  it("tracks daily Engineering work with scoped project access, one timer, and durable outcomes", async () => {
    await db.insert(departments).values({
      companyId, name: "Engineering", managerUserId: "manager", memberUserIds: ["member", "admin"],
    }).onConflictDoNothing();
    const [engineering] = await db.update(departments).set({ memberUserIds: ["member", "admin"] })
      .where(and(eq(departments.companyId, companyId), eq(departments.slug, "engineering"))).returning();
    const [another] = await db.insert(departments).values({
      companyId, name: "Daily plan elsewhere", managerUserId: "manager",
    }).returning();
    const [project, privateProject, unrelatedProject] = await db.insert(projects).values([
      { companyId, name: "Engineering project" },
      { companyId, name: "Private engineering project", visibility: "private", privacyOwnerUserId: "member" },
      { companyId, name: "Unrelated project" },
    ]).returning();
    await db.insert(departmentProjects).values([
      { departmentId: engineering!.id, projectId: project!.id, initialName: project!.name },
      { departmentId: engineering!.id, projectId: privateProject!.id, initialName: privateProject!.name },
    ]);
    const assigned = { companyId, assigneeUserId: "member", projectId: project!.id };
    const [first, second, privateTask, outsideTask, unassigned, finished] = await db.insert(issues).values([
      { ...assigned, title: "Build dashboard" },
      { ...assigned, title: "Review dashboard" },
      { ...assigned, title: "Private design", projectId: privateProject!.id },
      { ...assigned, title: "Unrelated task", projectId: unrelatedProject!.id },
      { ...assigned, title: "Someone else’s task", assigneeUserId: "admin" },
      { ...assigned, title: "Previously completed task", status: "done" },
    ]).returning();
    const endpoint = `${path}/${engineering!.id}/daily-tasks`;
    const read = (actor = "member") => request(app).get(endpoint).set("x-actor", actor);
    const write = (input: Record<string, unknown>, actor = "member") =>
      request(app).post(endpoint).set("x-actor", actor).send(input);
    const initial = (await read().expect(200).expect("Cache-Control", "no-store")).body;
    const { day } = initial;
    expect(initial.available.map(({ issueId }: { issueId: string }) => issueId)).toEqual([first!.id, privateTask!.id, second!.id]);
    await read("outside").expect(404);
    await read("agent").expect(403);
    await request(app).get(`${path}/${another!.id}/daily-tasks`).expect(404);
    await read().query({ day: "2026-02-30" }).expect(400);
    await read().query({ day: "0000-01-01" }).expect(400);
    await write({ action: "add", day, issueId: first!.id }, "owner").expect(403);
    await write({ action: "add", day, issueId: first!.id }, "admin").expect(404);
    for (const issue of [outsideTask!, finished!, unassigned!]) {
      await write({ action: "add", day, issueId: issue.id }).expect(404);
    }

    for (const issue of [first!, first!, second!, privateTask!]) {
      await write({ action: "add", day, issueId: issue.id }).expect(204);
    }
    const target = { day, issueId: first!.id };
    const attempts = await Promise.all([first!, second!].map(({ id }) =>
      write({ action: "start", day, issueId: id, revision: 0 })));
    expect(attempts.map(({ status }) => status).sort()).toEqual([204, 409]);
    if (attempts[1]!.status === 204) {
      await write({ action: "pause", day, issueId: second!.id, revision: 1 }).expect(204);
      await write({ ...target, action: "start", revision: 0 }).expect(204);
    }
    const now = new Date();
    await db.update(departmentDailyTasks).set({ startedAt: new Date(now.getTime() - 90_000) })
      .where(eq(departmentDailyTasks.issueId, first!.id));
    await write({ ...target, action: "pause", revision: 1 }).expect(204);
    await write({ ...target, action: "log", minutes: 15, revision: 2 }).expect(204);
    await write({ ...target, action: "log", minutes: 15, revision: 2 }).expect(409);
    await write({ ...target, action: "blocker", blocker: "Waiting for review", revision: 3 }).expect(204);
    await write({ ...target, action: "blocker", blocker: null, revision: 4 }).expect(204);
    await db.update(issues).set({ status: "blocked" }).where(eq(issues.id, first!.id));
    await db.update(issues).set({ status: "done", completedAt: now }).where(eq(issues.id, first!.id));
    await db.update(issues).set({ status: "todo", completedAt: null }).where(eq(issues.id, first!.id));

    for (const actor of ["owner", "manager"]) {
      const { body } = await read(actor).query({ day }).expect(200);
      expect(body.teamView).toBe(true);
      expect(body.tasks).toHaveLength(2);
      const entry = body.tasks.find(({ issueId }: { issueId: string }) => issueId === first!.id);
      expect(entry).toMatchObject({ userId: "member", completedAt: now.toISOString(), startedAt: null, blockedDuringDay: true });
      expect(entry.loggedSeconds).toBeGreaterThanOrEqual(990);
      expect(entry.loggedSeconds).toBeLessThan(1000);
    }
    await read("admin").expect(200).expect(({ body }) => expect(body.tasks).toEqual([]));
    await read().query({ day: "2000-01-01" }).expect(200).expect(({ body }) => {
      expect(body.tasks).toEqual([]);
      expect(body.available).toEqual([]);
    });
    const audit = (await db.select().from(activityLog)).filter(({ action, entityId }) =>
      action === "department.daily_task.add" && entityId === first!.id);
    expect(audit).toHaveLength(1);
  });

  it("keeps department slugs stable on rename and clear of reserved routes and collisions", async () => {
    async function create(name: string) {
      const { body } = await request(app).post(path).send({
        name, managerUserId: null, leadAgentId: null, memberUserIds: [], botAgentIds: [],
      }).expect(201);
      return body;
    }
    const first = await create("URL Engineering");
    const second = await create("URL_Engineering");
    const reserved = await create("Settings");
    expect(first.slug).toBe("url-engineering");
    expect(second.slug).toBe("url-engineering-2");
    expect(reserved.slug).toBe("settings-team");
    await request(app).put(`${path}/${first.id}`).send({
      revision: first.revision,
      department: { ...initial, managerUserId: null, name: "Renamed URL Engineering" },
    }).expect(200).expect(({ body }) => expect(body.slug).toBe(first.slug));
    await request(app).get(path).expect(200).expect(({ body }) => {
      expect(body.departments).toContainEqual(expect.objectContaining({ id: first.id, slug: first.slug }));
    });
  });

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
