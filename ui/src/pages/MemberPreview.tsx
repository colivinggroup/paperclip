import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Building2, CircleCheck, House, Inbox, LayoutDashboard, List } from "lucide-react";
import { HUMAN_COMPANY_MEMBERSHIP_ROLE_LABELS } from "@paperclipai/shared";
import { accessApi, type MemberPreviewView } from "@/api/access";
import { useAccountIdentity } from "@/api/companies-query";
import { CompanyPatternIcon } from "@/components/CompanyPatternIcon";
import { DepartmentCards } from "@/components/DepartmentCards";
import { DepartmentNavigation } from "@/components/DepartmentNavigation";
import { EmptyState } from "@/components/EmptyState";
import { Identity } from "@/components/Identity";
import { QueryErrorState } from "@/components/QueryView";
import { SidebarNavItem } from "@/components/SidebarNavItem";
import { MemberPreviewTasks } from "@/components/MemberPreviewTasks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useCompany } from "@/context/CompanyContext";
import { Link, Navigate, useParams, useSearchParams } from "@/lib/router";

const membersPath = "/company/settings/members";

export function MemberPreview() {
  const { companyPrefix, memberId, departmentId, departmentView } = useParams();
  const { companies, loading, error, retryCompanies } = useCompany();
  const { userId, current: accountCurrent } = useAccountIdentity();
  const [search] = useSearchParams();
  const company = companies.find(({ issuePrefix }) => issuePrefix.toUpperCase() === companyPrefix?.toUpperCase());
  const basePath = `${membersPath}/${memberId}/preview/departments`;
  const requestedView = departmentId ? departmentView : search.get("view");
  const view: MemberPreviewView = requestedView === "inbox" || requestedView === "mine" ? requestedView : "all";
  const preview = useQuery({
    queryKey: ["member-preview", userId, company?.id, memberId, departmentId, view],
    queryFn: ({ signal }) => accessApi.previewMember(company!.id, memberId!, view, departmentId, { signal }),
    enabled: Boolean(accountCurrent && company && memberId),
    gcTime: 0,
    retry: false,
  });
  const data = accountCurrent && !preview.isError ? preview.data : undefined;
  const department = data?.directory.departments.find(({ id }) => id === data.selectedDepartmentId);
  const dashboard = requestedView == null;
  const viewLabel = view === "inbox" ? "Inbox" : view === "mine" ? "My tasks" : "All tasks";
  const ViewIcon = dashboard ? (department ? House : LayoutDashboard) : view === "inbox" ? Inbox : view === "mine" ? CircleCheck : List;
  const manager = data?.people.find(({ id }) => id === department?.managerUserId);
  const agent = data?.agents.find(({ id }) => id === department?.leadAgentId);
  const heading = useRef<HTMLHeadingElement>(null);
  const hasPreview = Boolean(data);
  useEffect(() => {
    if (hasPreview) heading.current?.focus();
  }, [departmentId, hasPreview, memberId, requestedView]);
  const roleLabel = data?.member.role
    ? HUMAN_COMPANY_MEMBERSHIP_ROLE_LABELS[data.member.role]
    : undefined;

  if (data && !departmentId && data.selectedDepartmentId) {
    return <Navigate to={`${basePath}/${data.selectedDepartmentId}`} replace />;
  }

  return (
    <div className="member-preview flex min-h-dvh flex-col bg-background text-foreground">
      <header className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b bg-secondary px-4 py-3 text-secondary-foreground sm:px-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">{data ? `Viewing as ${data.member.name}` : "Member preview"}</span>
          <Badge variant="outline" className="bg-card text-secondary-foreground">Read-only</Badge>
          {roleLabel && <span className="text-sm text-muted-foreground">{roleLabel}</span>}
        </div>
        <Button size="sm" asChild>
          <Link to={membersPath}><ArrowLeft className="size-4" aria-hidden /> Return to members</Link>
        </Button>
      </header>
      {(loading || (company && (!accountCurrent || preview.isPending))) && <p role="status" className="p-6 text-sm text-muted-foreground">Loading member view…</p>}
      {error && !company && <QueryErrorState error={error} action="load organization" onRetry={() => void retryCompanies()} />}
      {!loading && !error && !company && <EmptyState icon={Building2} message="This organization is unavailable." />}
      {preview.isError && <QueryErrorState error={preview.error} action="load member view" onRetry={() => void preview.refetch()} />}
      {data && (
        <div className="flex flex-1 flex-col md:flex-row">
          <aside className="flex flex-col gap-5 border-b bg-sidebar px-4 py-5 md:w-60 md:shrink-0 md:border-r md:border-b-0 xl:w-64">
            <div className="flex min-w-0 items-center gap-3 px-2">
              {company && <CompanyPatternIcon companyName={company.name} logoUrl={company.logoUrl} className="size-8" />}
              <span className="truncate text-lg font-semibold">{company?.name}</span>
            </div>
            {data.directory.departments.length > 0
              ? <DepartmentNavigation directory={data.directory} basePath={basePath} />
              : <nav aria-label="Member navigation" className="member-preview-fallback-nav grid gap-1.5">
                <SidebarNavItem to={basePath} end label="Dashboard" icon={LayoutDashboard} active={dashboard} />
                <SidebarNavItem to={`${basePath}?view=inbox`} end label="Inbox" icon={Inbox} active={view === "inbox"} />
                <SidebarNavItem to={`${basePath}?view=tasks`} end label="All tasks" icon={List} active={!dashboard && view === "all"} />
                <SidebarNavItem to={`${basePath}?view=mine`} end label="My tasks" icon={CircleCheck} active={view === "mine"} />
              </nav>}
            {department && (
              <section aria-label={`${department.name} team`} className="grid gap-3 border-t px-2 pt-4">
                <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Team</h2>
                {data.people.map(({ id, name, image }) => (
                  <div key={id} className="flex flex-wrap items-center justify-between gap-2">
                    <Identity name={name} avatarUrl={image} size="xs" />
                    {id === department.managerUserId && <span className="text-xs text-muted-foreground">Manager</span>}
                  </div>
                ))}
                {data.agents.toSorted((a, b) => Number(b.id === department.leadAgentId) - Number(a.id === department.leadAgentId)).map(({ id, name }) => (
                  <div key={id} className="flex flex-wrap items-center justify-between gap-2">
                    <Identity name={name} size="xs" />
                    <span className="text-xs text-muted-foreground">{id === department.leadAgentId ? "Agent" : "Bot"}</span>
                  </div>
                ))}
                {!data.people.length && !data.agents.length && <p className="text-sm text-muted-foreground">No team members to show.</p>}
              </section>
            )}
          </aside>
          <main className="flex min-w-0 flex-1 flex-col bg-muted">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b bg-card px-4 py-5 sm:px-8 sm:py-7">
              <div className="flex min-w-0 items-center gap-4">
                <span className="member-preview-header-icon grid size-12 shrink-0 place-items-center rounded-xl" aria-hidden>
                  <ViewIcon className="size-5" />
                </span>
                <div className="grid min-w-0 gap-1">
                  {department && !dashboard && <p className="text-sm text-muted-foreground">{department.name}</p>}
                  <h1 ref={heading} tabIndex={-1} className="break-words text-2xl font-semibold tracking-tight focus:outline-none">
                    {dashboard ? department?.name ?? "Dashboard" : viewLabel}
                  </h1>
                </div>
              </div>
              {dashboard && (manager || agent) && (
                <div aria-label="Department leadership" className="flex flex-wrap gap-3">
                  {manager && <div className="grid gap-1 rounded-xl border px-3 py-2">
                    <Identity name={manager.name} avatarUrl={manager.image} size="sm" />
                    <span className="text-xs text-muted-foreground">Department manager</span>
                  </div>}
                  {agent && <div className="grid gap-1 rounded-xl border px-3 py-2">
                    <Identity name={agent.name} size="sm" />
                    <span className="text-xs text-muted-foreground">Department agent</span>
                  </div>}
                </div>
              )}
            </div>
            <div className="grid min-w-0 gap-4 p-4 sm:p-8">
              {!department && data.directory.departments.length > 0 ? (
                <DepartmentCards departments={data.directory.departments} basePath={basePath} />
              ) : (
                <>
                  <p className="text-sm text-muted-foreground">
                    {!department && dashboard && "This member has no department assignments. "}
                    This preview includes shared tasks only.
                  </p>
                  <MemberPreviewTasks key={departmentId ?? "company"} tasks={data.tasks} view={view} hasMoreTasks={data.hasMoreTasks} />
                </>
              )}
            </div>
          </main>
        </div>
      )}
    </div>
  );
}
