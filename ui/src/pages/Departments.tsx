import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Building2, House, LayoutDashboard, Plus } from "lucide-react";
import type { Department, DepartmentInput } from "@paperclipai/shared";
import { departmentsApi } from "../api/departments";
import { DepartmentRoster } from "../components/DepartmentRoster";
import { DepartmentCards } from "../components/DepartmentCards";
import { EmptyState } from "../components/EmptyState";
import { QueryErrorState } from "../components/QueryView";
import { WorkspacePageHeader } from "../components/TaskWorkspaceToolbar";
import { Button } from "../components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "../components/ui/dialog";
import { Input } from "../components/ui/input";
import { useBreadcrumbs } from "../context/BreadcrumbContext";
import { useCompany } from "../context/CompanyContext";
import { useDialogActions } from "../context/DialogContext";
import { useDepartmentProjects } from "../hooks/useDepartmentProjects";
import { departmentDirectoryKey, useDepartments } from "../hooks/useDepartments";
import { departmentMemberName, useDepartmentRoster } from "../hooks/useDepartmentRoster";
import { Link, Navigate, useNavigate, useParams } from "../lib/router";
import { DepartmentReports } from "./DepartmentReports";
import { OrganizationIssues } from "./Issues";

type Option = { id: string; name: string };
const byName = (a: Option, b: Option) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
const pickerClass = "h-9 w-full rounded-md border border-input bg-background px-2 text-sm";

function DepartmentEditor({ companyId, department, humans, agents, close }: {
  companyId: string;
  department: Department | null;
  humans: Option[];
  agents: Option[];
  close: () => void;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<DepartmentInput>(() => department ? {
    name: department.name,
    managerUserId: humans.some(({ id }) => id === department.managerUserId) ? department.managerUserId : null,
    leadAgentId: agents.some(({ id }) => id === department.leadAgentId) ? department.leadAgentId : null,
    memberUserIds: department.memberUserIds.filter((userId) => humans.some(({ id }) => id === userId)),
    botAgentIds: department.botAgentIds.filter((agentId) => agents.some(({ id }) => id === agentId)),
  } : { name: "", managerUserId: null, leadAgentId: null, memberUserIds: [], botAgentIds: [] });
  const save = useMutation({
    mutationFn: (input: DepartmentInput) => department
      ? departmentsApi.update(companyId, department.id, department.revision, input)
      : departmentsApi.create(companyId, input),
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: departmentDirectoryKey(companyId) });
      close();
      if (!department) navigate(`/departments/${saved.id}`);
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save.mutate(draft);
  }

  function toggle(field: "memberUserIds" | "botAgentIds", id: string, checked: boolean) {
    setDraft((current) => ({
      ...current,
      [field]: checked ? [...current[field], id] : current[field].filter((value) => value !== id),
    }));
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !save.isPending) close(); }}>
      <DialogContent className="max-h-dvh overflow-y-auto">
        <DialogHeader><DialogTitle>{department ? "Edit department" : "New department"}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="grid gap-4">
          <label className="grid gap-1.5 text-sm">Name
            <Input required maxLength={100} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
          </label>
          <label className="grid gap-1.5 text-sm">Manager
            <select aria-label="Manager" className={pickerClass} value={draft.managerUserId ?? ""} onChange={(event) => setDraft({
              ...draft, managerUserId: event.target.value || null, memberUserIds: draft.memberUserIds.filter((id) => id !== event.target.value),
            })}>
              <option value="">Unassigned</option>
              {humans.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          <label className="grid gap-1.5 text-sm">Department agent
            <select aria-label="Department agent" className={pickerClass} value={draft.leadAgentId ?? ""} onChange={(event) => setDraft({
              ...draft, leadAgentId: event.target.value || null, botAgentIds: draft.botAgentIds.filter((id) => id !== event.target.value),
            })}>
              <option value="">Unassigned</option>
              {agents.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          <fieldset className="grid gap-1 text-sm">
            <legend className="mb-1 font-medium">People</legend>
            <div className="max-h-32 overflow-y-auto">
              {humans.filter(({ id }) => id !== draft.managerUserId).map(({ id, name }) => (
                <label key={id} className="flex items-center gap-2 py-1">
                  <input type="checkbox" checked={draft.memberUserIds.includes(id)} onChange={(event) => toggle("memberUserIds", id, event.target.checked)} />
                  {name}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="grid gap-1 text-sm">
            <legend className="mb-1 font-medium">Bots under the department agent</legend>
            {draft.leadAgentId || draft.botAgentIds.length > 0 ? (
              <div className="max-h-32 overflow-y-auto">
                {agents.filter(({ id }) => id !== draft.leadAgentId).map(({ id, name }) => (
                  <label key={id} className="flex items-center gap-2 py-1">
                    <input type="checkbox" checked={draft.botAgentIds.includes(id)} disabled={!draft.leadAgentId && !draft.botAgentIds.includes(id)}
                      onChange={(event) => toggle("botAgentIds", id, event.target.checked)} />
                    {name}
                  </label>
                ))}
              </div>
            ) : <p className="text-muted-foreground">Choose the department agent to add bots.</p>}
          </fieldset>
          {save.error && <p role="alert" className="text-sm text-destructive">{save.error.message}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close} disabled={save.isPending}>Cancel</Button>
            <Button type="submit" disabled={save.isPending || !draft.name.trim() || (!draft.leadAgentId && draft.botAgentIds.length > 0)}>Save department</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function Departments() {
  const { selectedCompanyId } = useCompany();
  const { departmentId, departmentView, departmentProjectId } = useParams<{ departmentId: string; departmentView: string; departmentProjectId: string }>();
  const { setBreadcrumbs } = useBreadcrumbs();
  const { openNewIssue } = useDialogActions();
  const directory = useDepartments(selectedCompanyId);
  const department = directory.data?.departments.find(({ id }) => id === departmentId);
  const projectView = departmentView === "projects" && Boolean(departmentProjectId);
  const projectsQuery = useDepartmentProjects(selectedCompanyId, projectView ? department?.id : undefined);
  const project = projectsQuery.data?.projects.find(({ id }) => id === departmentProjectId);
  const taskView = departmentView === "inbox" || departmentView === "mine" ? departmentView : undefined;
  const reportsView = departmentView === "reports";
  const viewName = projectView ? project?.name : reportsView ? "Reports" : taskView === "inbox" ? "Inbox" : taskView === "mine" ? "My tasks" : "All tasks";
  const [editing, setEditing] = useState(false);
  useEffect(() => setEditing(false), [selectedCompanyId, departmentId]);
  const showRoster = Boolean(department && !departmentView);
  const { users: userQuery, agents: agentQuery } = useDepartmentRoster(selectedCompanyId, {
    loadUsers: editing || showRoster, loadAgents: editing || showRoster,
  });
  useEffect(() => {
    setBreadcrumbs(department
      ? [
        { label: department.name, href: `/departments/${department.id}` },
        ...(departmentView && viewName ? [{ label: viewName }] : []),
      ]
      : [{ label: "Dashboard" }]);
  }, [department, departmentView, setBreadcrumbs, viewName]);

  if (directory.isError) return <QueryErrorState error={directory.error} action="load departments" onRetry={() => void directory.refetch()} />;
  if (!selectedCompanyId || !directory.data) return <p role="status" className="text-sm text-muted-foreground">Loading departments…</p>;
  const { canManage, defaultDepartmentId, departments } = directory.data;
  if (!departmentId && defaultDepartmentId && !canManage) return <Navigate to={`/departments/${defaultDepartmentId}`} replace />;
  if (projectView && department && selectedCompanyId) {
    if (projectsQuery.isError) return <QueryErrorState error={projectsQuery.error} action="load project" onRetry={() => void projectsQuery.refetch()} />;
    if (!projectsQuery.data) return <p role="status" className="text-sm text-muted-foreground">Loading project…</p>;
    if (!project) return <EmptyState icon={Building2} message="This department project is unavailable." />;
    return <OrganizationIssues key={project.id} departmentId={department.id} projectId={project.id}
      workspaceTitle={project.name} workspaceContext={department.name}
      toolbarContext={<Button asChild variant="ghost" size="sm"><Link to={`/projects/${project.id}/overview`}>Project details</Link></Button>} />;
  }
  if (departmentProjectId) return <EmptyState icon={Building2} message="This department project is unavailable." />;
  if (departmentId && (!department || (departmentView && !taskView && departmentView !== "tasks" && !reportsView))) return <EmptyState icon={Building2} message="This department is unavailable." />;
  if (reportsView && department && directory.data.reportDepartmentIds?.includes(department.id)) {
    return <DepartmentReports key={department.id} companyId={selectedCompanyId} department={department} />;
  }
  if (reportsView) return <EmptyState icon={Building2} message="This department report is unavailable." />;
  const directoryUsers = userQuery.data?.users ?? [];
  const humans = directoryUsers.map(({ principalId, user }) => ({
    id: principalId, name: departmentMemberName(user),
  })).sort(byName);
  const agents = (agentQuery.data ?? []).filter(({ status }) => status !== "terminated").map(({ id, name }) => ({ id, name })).sort(byName);

  return (
    <div className="grid grid-cols-1 gap-5">
      {!departmentView && <WorkspacePageHeader
        title={department?.name ?? "Dashboard"}
        icon={department ? House : LayoutDashboard}
        actions={(canManage || department) && <>
          {department && canManage && <Button asChild variant="ghost"><Link to="/departments">Manage departments</Link></Button>}
          {canManage && <Button variant={department ? "outline" : "default"} onClick={() => setEditing(true)}>{department ? "Edit department" : "New department"}</Button>}
          {department && <Button onClick={() => openNewIssue({ departmentId: department.id })}><Plus className="size-4" /> New task</Button>}
        </>}
      />}
      {department ? (
        <section aria-label="Department tasks" className="grid grid-cols-1 gap-3">
          {!departmentView && <h2 className="text-base font-semibold">All tasks</h2>}
          <OrganizationIssues key={`${department.id}:${departmentView ?? "overview"}`}
            departmentId={department.id} departmentView={taskView}
            workspaceTitle={departmentView ? viewName : undefined} workspaceContext={department.name} />
        </section>
      ) : departments.length > 0 ? (
        <DepartmentCards departments={departments} />
      ) : <EmptyState icon={Building2} message={canManage ? "Create a department to organize your team and tasks." : "You have no department assignments."} />}
      {showRoster && department && (
        <>
          {userQuery.isError
            ? <QueryErrorState error={userQuery.error} action="load department team" onRetry={() => void userQuery.refetch()} />
            : userQuery.isPending
              ? <p role="status" className="text-sm text-muted-foreground">Loading department team…</p>
              : <DepartmentRoster
                  title="Team"
                  members={directoryUsers
                    .filter(({ principalId }) => principalId === department.managerUserId || department.memberUserIds.includes(principalId))
                    .map(({ principalId, user }) => ({ id: principalId, name: user?.name?.trim() || "Company member", image: user?.image }))}
                  role={{ id: department.managerUserId, label: "Manager" }}
                  emptyMessage="No team members to show."
                />}
          {agentQuery.isError
            ? <QueryErrorState error={agentQuery.error} action="load department agents" onRetry={() => void agentQuery.refetch()} />
            : agentQuery.isPending
              ? <p role="status" className="text-sm text-muted-foreground">Loading department agents…</p>
              : <DepartmentRoster
                  title="Agents and bots"
                  members={agents.filter(({ id }) => id === department.leadAgentId || department.botAgentIds.includes(id))}
                  role={{ id: department.leadAgentId, label: "Lead" }}
                  emptyMessage="No agents or bots to show."
                />}
        </>
      )}
      {editing && !userQuery.isError && !agentQuery.isError && (!userQuery.isSuccess || !agentQuery.isSuccess) && (
        <p role="status" className="text-sm text-muted-foreground">Loading people and agents…</p>
      )}
      {editing && (userQuery.isError || agentQuery.isError) && (
        <QueryErrorState error={userQuery.error ?? agentQuery.error} action="load people and agents"
          onRetry={() => { void userQuery.refetch(); void agentQuery.refetch(); }} />
      )}
      {editing && userQuery.isSuccess && agentQuery.isSuccess && (
        <DepartmentEditor key={department?.id ?? "new"} companyId={selectedCompanyId} department={department ?? null}
          humans={humans} agents={agents} close={() => setEditing(false)} />
      )}
    </div>
  );
}
