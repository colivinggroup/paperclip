import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Building2, CircleCheck, Inbox, Plus } from "lucide-react";
import type { Department, DepartmentInput } from "@paperclipai/shared";
import { accessApi } from "../api/access";
import { agentsApi } from "../api/agents";
import { departmentsApi } from "../api/departments";
import { EmptyState } from "../components/EmptyState";
import { QueryErrorState } from "../components/QueryView";
import { Button } from "../components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "../components/ui/dialog";
import { Input } from "../components/ui/input";
import { useBreadcrumbs } from "../context/BreadcrumbContext";
import { useCompany } from "../context/CompanyContext";
import { useDialogActions } from "../context/DialogContext";
import { departmentDirectoryKey, useDepartments } from "../hooks/useDepartments";
import { queryKeys } from "../lib/queryKeys";
import { Link, Navigate, useNavigate, useParams } from "../lib/router";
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
  const { departmentId, departmentView } = useParams<{ departmentId: string; departmentView: string }>();
  const { setBreadcrumbs } = useBreadcrumbs();
  const { openNewIssue } = useDialogActions();
  const directory = useDepartments(selectedCompanyId);
  const department = directory.data?.departments.find(({ id }) => id === departmentId);
  const taskView = departmentView === "inbox" || departmentView === "mine" ? departmentView : undefined;
  const viewName = taskView === "inbox" ? "Inbox" : taskView === "mine" ? "My tasks" : "All tasks";
  const [editing, setEditing] = useState(false);
  useEffect(() => setEditing(false), [selectedCompanyId, departmentId]);
  const needsRoster = Boolean(department || editing);
  const userQuery = useQuery({
    queryKey: queryKeys.access.companyUserDirectory(selectedCompanyId!),
    queryFn: () => accessApi.listUserDirectory(selectedCompanyId!),
    enabled: Boolean(selectedCompanyId && needsRoster),
  });
  const agentQuery = useQuery({
    queryKey: queryKeys.agents.list(selectedCompanyId!),
    queryFn: () => agentsApi.list(selectedCompanyId!),
    enabled: Boolean(selectedCompanyId && needsRoster),
  });
  useEffect(() => {
    setBreadcrumbs(department
      ? [{ label: "Dashboard", href: "/departments" }, { label: department.name, href: `/departments/${department.id}` },
        ...(departmentView ? [{ label: viewName }] : [])]
      : [{ label: "Dashboard" }]);
  }, [department, departmentView, setBreadcrumbs, viewName]);

  if (directory.isError) return <QueryErrorState error={directory.error} action="load departments" onRetry={() => void directory.refetch()} />;
  if (!selectedCompanyId || !directory.data) return <p role="status" className="text-sm text-muted-foreground">Loading departments…</p>;
  const { canManage, defaultDepartmentId, departments } = directory.data;
  if (!departmentId && defaultDepartmentId && !canManage) return <Navigate to={`/departments/${defaultDepartmentId}`} replace />;
  if (departmentId && (!department || (departmentView && !taskView && departmentView !== "tasks"))) return <EmptyState icon={Building2} message="This department is unavailable." />;
  const humans = (userQuery.data?.users ?? []).map(({ principalId, user }) => ({
    id: principalId, name: user?.name || user?.email || "Company member",
  })).sort(byName);
  const agents = (agentQuery.data ?? []).filter(({ status }) => status !== "terminated").map(({ id, name }) => ({ id, name })).sort(byName);
  const manager = humans.find(({ id }) => id === department?.managerUserId);
  const lead = agents.find(({ id }) => id === department?.leadAgentId);
  const people = humans.filter(({ id }) => department?.memberUserIds.includes(id));
  const bots = agents.filter(({ id }) => department?.botAgentIds.includes(id));
  const base = department ? `/departments/${department.id}` : "";

  return (
    <div className="grid gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="grid gap-1">
          {department && departmentView && <p className="text-sm text-muted-foreground">{department.name}</p>}
          <h1 className="text-xl font-semibold">{departmentView ? viewName : department?.name ?? "Dashboard"}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {department && !departmentView && canManage && <Button asChild variant="ghost"><Link to="/departments">Manage departments</Link></Button>}
          {canManage && !departmentView && <Button variant={department ? "outline" : "default"} onClick={() => setEditing(true)}>{department ? "Edit department" : "New department"}</Button>}
          {department && <Button onClick={() => openNewIssue({ departmentId: department.id })}><Plus className="size-4" /> New task</Button>}
        </div>
      </header>
      {department ? (
        <>
          {!departmentView && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Link to={`${base}/inbox`} className="flex items-center gap-2 rounded-lg border p-4 font-medium hover:bg-accent">
                <Inbox className="size-4" aria-hidden /> Inbox <ArrowUpRight className="ml-auto size-4 text-muted-foreground" aria-hidden />
              </Link>
              <Link to={`${base}/mine`} className="flex items-center gap-2 rounded-lg border p-4 font-medium hover:bg-accent">
                <CircleCheck className="size-4" aria-hidden /> My tasks <ArrowUpRight className="ml-auto size-4 text-muted-foreground" aria-hidden />
              </Link>
            </div>
          )}
          {!departmentView && <section aria-label="Department team" className="grid gap-4 rounded-lg border p-4 sm:grid-cols-2">
            <div className="grid content-start gap-2">
              <h2 className="text-sm font-medium">Manager</h2>
              <p className="text-sm text-muted-foreground">{manager?.name ?? (department.managerUserId ? "Unavailable" : "Unassigned")}</p>
              <h2 className="text-sm font-medium">People</h2>
              {people.length > 0 ? <ul className="grid gap-1 text-sm">{people.map(({ id, name }) => <li key={id}>{name}</li>)}</ul>
                : <p className="text-sm text-muted-foreground">No additional members.</p>}
            </div>
            <div className="grid content-start gap-2">
              <h2 className="text-sm font-medium">Department agent</h2>
              {lead ? <Link className="text-sm hover:underline" to={`/agents/${lead.id}`}>{lead.name}</Link>
                : <p className="text-sm text-muted-foreground">{department.leadAgentId ? "Unavailable" : "Unassigned"}</p>}
              <h2 className="text-sm font-medium">Bots</h2>
              {bots.length > 0 ? <ul className="grid gap-1 border-l pl-3 text-sm">{bots.map(({ id, name }) => (
                <li key={id}><Link className="hover:underline" to={`/agents/${id}`}>{name}</Link></li>
              ))}</ul> : <p className="text-sm text-muted-foreground">No bots assigned.</p>}
            </div>
          </section>}
          <section aria-label="Department tasks" className="grid gap-3">
            {!departmentView && <h2 className="text-base font-semibold">All tasks</h2>}
            <OrganizationIssues key={`${department.id}:${departmentView ?? "overview"}`}
              departmentId={department.id} departmentView={taskView} />
          </section>
        </>
      ) : departments.length > 0 ? (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Departments">
          {departments.map(({ id, name, memberUserIds, managerUserId, leadAgentId, botAgentIds }) => {
            const peopleCount = memberUserIds.length + Number(Boolean(managerUserId));
            const agentCount = botAgentIds.length + Number(Boolean(leadAgentId));
            return (
              <li key={id}>
                <Link to={`/departments/${id}/inbox`} className="flex h-full flex-col gap-3 rounded-lg border bg-card p-5 text-card-foreground hover:bg-accent">
                  <span className="flex items-center justify-between">
                    <Building2 className="size-5" aria-hidden />
                    <ArrowUpRight className="size-4 text-muted-foreground" aria-hidden />
                  </span>
                  <strong className="text-base">{name}</strong>
                  <span className="text-sm text-muted-foreground">
                    {peopleCount} {peopleCount === 1 ? "person" : "people"} · {agentCount} {agentCount === 1 ? "agent" : "agents"}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : <EmptyState icon={Building2} message={canManage ? "Create a department to organize your team and tasks." : "You have no department assignments."} />}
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
