import type { ComponentType } from "react";
import type { DepartmentDirectory } from "@paperclipai/shared";
import { Building2, ChevronDown, ChevronRight, CircleCheck, Inbox, LayoutDashboard, List, type LucideIcon } from "lucide-react";
import { useLocation } from "@/lib/router";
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
  basePath = "/departments",
}: {
  directory: DepartmentDirectory;
  item?: NavItem;
  itemClassName?: string;
  basePath?: string;
}) {
  const { pathname } = useLocation();
  const activeId = departmentIdInPath(pathname);
  const singleId = directory.defaultDepartmentId;
  const taskLinks = (base: string) => (
    <>
      <Item to={`${base}/inbox`} label="Inbox" icon={Inbox} end className={itemClassName} />
      <Item to={`${base}/tasks`} label="All tasks" icon={List} end className={itemClassName} />
      <Item to={`${base}/mine`} label="My tasks" icon={CircleCheck} end className={itemClassName} />
    </>
  );

  return (
    <nav aria-label="Department navigation" className="department-navigation flex flex-col gap-1.5">
      <Item to={singleId ? `${basePath}/${singleId}` : basePath} label="Dashboard" icon={LayoutDashboard} end className={itemClassName} />
      {singleId ? taskLinks(`${basePath}/${singleId}`) : directory.departments.map(({ id, name }) => {
        const base = `${basePath}/${id}`;
        const active = activeId === id;
        return (
          <div key={id} className="grid gap-1.5" data-department-expanded={active}>
            <Item to={`${base}/inbox`} label={name} icon={Building2} active={false} className={itemClassName} end
              trailing={active ? <ChevronDown className="size-4" aria-hidden /> : <ChevronRight className="size-4" aria-hidden />} />
            {active && (
              <div className="ml-5 grid gap-1.5 border-l pl-1">
                {taskLinks(base)}
                <Item to={base} label="Overview" icon={LayoutDashboard} end className={itemClassName} />
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}

export function departmentIdInPath(pathname: string) {
  return /(?:^|\/)departments\/([0-9a-f-]{36})(?:\/|$)/i.exec(pathname)?.[1];
}
