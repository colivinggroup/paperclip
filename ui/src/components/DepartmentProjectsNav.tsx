import { useId, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Lock, Plus } from "lucide-react";
import { departmentProjectTemplateSchema, type DepartmentProjectInput } from "@paperclipai/shared";
import { useCompany } from "@/context/CompanyContext";
import { departmentsApi } from "@/api/departments";
import { describeError, isTransientError } from "@/api/errors";
import { useNavigate } from "@/lib/router";
import { queryKeys } from "@/lib/queryKeys";
import { departmentProjectsKey, useDepartmentProjects } from "@/hooks/useDepartmentProjects";
import { useToastActions } from "@/context/ToastContext";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";
import { Input } from "./ui/input";
import { NativeSelect } from "./ui/select";
import { SidebarNavItem } from "./SidebarNavItem";

function readProjectTemplate() {
  const value = import.meta.env.VITE_PAPERCLIP_DEPARTMENT_PROJECT_TEMPLATE;
  if (!value) return undefined;
  try {
    return departmentProjectTemplateSchema.safeParse(JSON.parse(value)).data;
  } catch {
    return undefined;
  }
}

const configuredTemplate = readProjectTemplate();
type ProjectTemplate = NonNullable<typeof configuredTemplate>;

export function DepartmentProjectsNav({ base, companyId, departmentId, departmentSlug, itemClassName }: {
  base: string;
  companyId: string;
  departmentId: string;
  departmentSlug?: string;
  itemClassName?: string;
}) {
  const { selectedCompany } = useCompany();
  const query = useDepartmentProjects(companyId, departmentId);
  const [open, setOpen] = useState(false);
  const [projectsExpanded, setProjectsExpanded] = useState(true);
  const projectsId = useId();
  const visibleData = query.error && !isTransientError(query.error) ? undefined : query.data;
  const projects = visibleData?.projects ?? [];
  const Chevron = projectsExpanded ? ChevronDown : ChevronRight;
  const template = visibleData?.canCreateBatch && configuredTemplate
    && configuredTemplate.companyPrefix.toUpperCase() === selectedCompany?.issuePrefix.toUpperCase()
    && configuredTemplate.departmentSlug === departmentSlug ? configuredTemplate : undefined;

  return (
    <section aria-label="Department projects" className="mt-2 grid gap-1">
      <div className="flex min-h-7 items-center gap-1 px-4">
        <h3 className="mr-auto text-xs font-medium uppercase tracking-wide text-muted-foreground">Projects</h3>
        {visibleData?.canCreate && <Button type="button" size="icon-sm" variant="ghost" aria-label="Add project"
          onClick={() => setOpen(true)}><Plus className="size-4" /></Button>}
        {projects.length > 0 && (
          <Button type="button" size="icon-sm" variant="ghost"
            aria-label={projectsExpanded ? "Collapse projects" : "Expand projects"}
            aria-expanded={projectsExpanded} aria-controls={projectsId}
            onClick={() => setProjectsExpanded((expanded) => !expanded)}>
            <Chevron className="size-4" aria-hidden />
          </Button>
        )}
      </div>
      <div id={projectsId} hidden={!projectsExpanded} className={projectsExpanded ? "grid gap-1" : undefined}>
        {projectsExpanded && projects.map((project) => (
          <SidebarNavItem key={project.id} to={`${base}/projects/${project.id}`} label={project.name} end
            className={itemClassName}
            iconNode={<span aria-hidden className="size-2.5 rounded-sm bg-muted-foreground" style={project.color ? { backgroundColor: project.color } : undefined} />}
            trailing={project.visibility === "private" && <Lock className="size-3 text-muted-foreground" aria-label="Private project" />} />
        ))}
      </div>
      {!visibleData && query.error && <Button type="button" variant="ghost" size="sm" onClick={() => void query.refetch()}>Retry projects</Button>}
      {open && visibleData?.canCreate && <NewDepartmentProject companyId={companyId} departmentId={departmentId}
        base={base} template={template} close={() => setOpen(false)} />}
    </section>
  );
}

function NewDepartmentProject({ base, companyId, departmentId, template, close }: {
  base: string;
  companyId: string;
  departmentId: string;
  template?: ProjectTemplate;
  close: () => void;
}) {
  const [name, setName] = useState("");
  const [visibility, setVisibility] = useState<DepartmentProjectInput["visibility"]>("open");
  const nameId = useId();
  const visibilityId = useId();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const toast = useToastActions();
  const refresh = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: departmentProjectsKey(companyId, departmentId) }),
    queryClient.invalidateQueries({ queryKey: queryKeys.projects.all(companyId) }),
  ]);
  const create = useMutation({
    mutationFn: () => departmentsApi.createProject(companyId, departmentId, { name, visibility }),
    onSuccess: async (project) => {
      await refresh();
      navigate(`${base}/projects/${project.id}`);
      close();
    },
  });
  const addTemplateProjects = useMutation({
    mutationFn: (projects: DepartmentProjectInput[]) => departmentsApi.createProjectBatch(companyId, departmentId, projects),
    onSuccess: async ({ projects }) => {
      await refresh();
      toast.pushToast({
        title: projects.length ? `Added ${projects.length} projects` : "Template projects are already set up",
        tone: "success",
      });
      close();
    },
  });
  const pending = create.isPending || addTemplateProjects.isPending;
  const error = create.error ?? addTemplateProjects.error;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending || !name.trim()) return;
    addTemplateProjects.reset();
    create.mutate();
  }

  return (
    <Dialog open onOpenChange={(next) => { if (!next && !pending) close(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add project</DialogTitle>
          <DialogDescription>Create a project in this department.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4">
          <div className="grid gap-1.5">
            <label htmlFor={nameId} className="text-sm font-medium">Project name</label>
            <Input id={nameId} value={name} maxLength={120} required disabled={pending}
              onChange={(event) => setName(event.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <label htmlFor={visibilityId} className="text-sm font-medium">Visibility</label>
            <NativeSelect id={visibilityId} value={visibility} disabled={pending}
              onChange={(event) => setVisibility(event.target.value as DepartmentProjectInput["visibility"])}>
              <option value="open">Organization</option>
              <option value="private">Private</option>
            </NativeSelect>
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{describeError(error).body}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close} disabled={pending}>Cancel</Button>
            <Button type="submit" disabled={pending || !name.trim()}>{create.isPending ? "Creating…" : "Create project"}</Button>
          </DialogFooter>
        </form>
        {template && (
          <div className="grid justify-items-start gap-2 border-t pt-3">
            <p className="text-sm text-muted-foreground">Create {template.projects.length} empty projects from the configured template.</p>
            <Button type="button" variant="outline" disabled={pending} onClick={() => {
              create.reset();
              addTemplateProjects.mutate(template.projects);
            }}>{addTemplateProjects.isPending ? "Adding projects…" : template.label}</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
