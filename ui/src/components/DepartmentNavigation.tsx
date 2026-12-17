import { useId, useState, type ComponentType } from "react";
import type { DepartmentDirectory } from "@paperclipai/shared";
import { ChartNoAxesCombined, Building2, ChevronDown, ChevronRight, CircleCheck, Inbox, LayoutDashboard, List, type LucideIcon } from "lucide-react";
import { useLocation } from "@/lib/router";
import { DepartmentProjectsNav } from "./DepartmentProjectsNav";
import { Button } from "./ui/button";
import { SidebarNavItem } from "./SidebarNavItem";

type NavItem = ComponentType<{
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
  active?: boolean;
  className?: string;
  trailing?: React.ReactNode;
}>;

export function DepartmentNavigation({
  directory,
  item: Item = SidebarNavItem,
  itemClassName,
  companyId,
  basePath = "/departments",
}: {
  directory: DepartmentDirectory;
  item?: NavItem;
  itemClassName?: string;
  companyId?: string | null;
  basePath?: string;
}) {
  const { pathname } = useLocation();
  const activeId = departmentIdInPath(pathname);
  const panelPrefix = useId();
  const [expandedById, setExpandedById] = useState<Partial<Record<string, boolean>>>({});
  const singleId = !activeId || activeId === directory.defaultDepartmentId ? directory.defaultDepartmentId : null;
  const taskLinks = (base: string, id: string, slug?: string) => (
    <>
      <Item to={`${base}/inbox`} label="Inbox" icon={Inbox} end className={itemClassName} />
      <Item to={`${base}/tasks`} label="All tasks" icon={List} end className={itemClassName} />
      <Item to={`${base}/mine`} label="My tasks" icon={CircleCheck} end className={itemClassName} />
      {directory.reportDepartmentIds?.includes(id) && (
        <Item to={`${base}/reports`} label="Reports" icon={ChartNoAxesCombined} end className={itemClassName} />
      )}
      {companyId && <DepartmentProjectsNav key={id} base={base} companyId={companyId} departmentId={id} departmentSlug={slug} itemClassName={itemClassName} />}
    </>
  );

  return (
    <nav aria-label="Department navigation" className="department-navigation flex flex-col gap-1.5">
      <Item to={singleId ? `${basePath}/${singleId}` : basePath} label="Dashboard" icon={LayoutDashboard} end className={itemClassName} />
      {singleId ? taskLinks(`${basePath}/${singleId}`, singleId, directory.departments.find(({ id }) => id === singleId)?.slug) : directory.departments.map(({ id, name, slug }) => {
        const base = `${basePath}/${id}`;
        const expanded = expandedById[id] ?? (activeId === id);
        const panelId = `${panelPrefix}-${id}`;
        const Chevron = expanded ? ChevronDown : ChevronRight;
        return (
          <div key={id} className="grid gap-1.5" data-department-expanded={expanded}>
            <div className="relative">
              <Item to={base} label={name} icon={Building2} className={itemClassName} end
                trailing={<span className="size-7 shrink-0" aria-hidden />} />
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="absolute right-3 top-1/2 -translate-y-1/2"
                aria-label={`${expanded ? "Collapse" : "Expand"} ${name}`}
                aria-expanded={expanded}
                aria-controls={panelId}
                onClick={() => setExpandedById((previous) => ({ ...previous, [id]: !expanded }))}
              >
                <Chevron className="size-4" aria-hidden />
              </Button>
            </div>
            <div id={panelId} hidden={!expanded} className={expanded ? "ml-5 grid gap-1.5 border-l pl-1" : undefined}>
              {expanded && taskLinks(base, id, slug)}
            </div>
          </div>
        );
      })}
    </nav>
  );
}

export function departmentIdInPath(pathname: string) {
  return /(?:^|\/)departments\/([0-9a-f-]{36})(?:\/|$)/i.exec(pathname)?.[1];
}

export function departmentProjectIdInPath(pathname: string) {
  return /(?:^|\/)departments\/[0-9a-f-]{36}\/projects\/([0-9a-f-]{36})(?:\/|$)/i.exec(pathname)?.[1];
}
