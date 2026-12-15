import type { Department } from "@paperclipai/shared";
import { isBoardPathWithoutPrefix, isGlobalPath } from "./company-routes";

const standaloneRoots = new Set([
  "api", "assets", "chat-identity", "fonts", "mcp-device", "oauth-handoff", "onboarding",
  "tests", "ux-lab",
]);

function isStandalone(pathname: string, root: string) {
  return isGlobalPath(pathname) || standaloneRoots.has(root);
}

function splitPath(pathname: string) {
  const [, root = "", tail = ""] = /^\/([^/]+)(.*)$/.exec(pathname) ?? [];
  return [root, tail] as const;
}

export function singleCompanyPaths(companyPrefix: string, departments: readonly Pick<Department, "id" | "slug">[]) {
  const prefix = `/${companyPrefix}`;
  const bySlug = new Map(departments.flatMap(({ id, slug }) => slug ? [[slug, id] as const] : []));
  const byId = new Map(departments.flatMap(({ id, slug }) => slug ? [[id, slug] as const] : []));
  const hasDepartments = departments.length > 0;

  function internalPath(pathname: string) {
    if (!pathname.startsWith("/") || pathname.startsWith("//")) return pathname;
    const [root, tail] = splitPath(pathname);
    const key = root.toLowerCase();
    if (key === companyPrefix.toLowerCase()) return `${prefix}${tail}`;
    if (key === "onboarding" && /^\/agent\/?$/.test(tail)) return `${prefix}/onboarding`;
    if (!root || isStandalone(pathname, key)) return pathname;
    if (key === "settings") return `${prefix}/company/settings${tail}`;
    if (key === "dashboard" && (!tail || tail === "/") && hasDepartments) return `${prefix}/departments`;
    const departmentId = !isBoardPathWithoutPrefix(pathname) ? bySlug.get(key) : undefined;
    if (departmentId) return `${prefix}/departments/${departmentId}${tail}`;
    return `${prefix}${pathname}`;
  }

  function publicPath(pathname: string) {
    if (!pathname.startsWith("/") || pathname.startsWith("//")) return pathname;
    const [root, tail] = splitPath(pathname);
    if (root.toLowerCase() !== companyPrefix.toLowerCase()) return pathname;
    const [segment, remaining] = splitPath(tail);
    if (segment === "departments") {
      const [departmentId, view] = splitPath(remaining);
      if (!departmentId) return hasDepartments ? "/dashboard" : "/departments";
      const slug = byId.get(departmentId);
      if (slug && !isStandalone(`/${slug}`, slug) && !isBoardPathWithoutPrefix(`/${slug}`)) {
        return `/${slug}${view}`;
      }
    }
    if (segment === "company" && /^\/settings(?:\/|$)/.test(remaining)) return remaining;
    if (segment === "onboarding" && !remaining) return "/onboarding/agent";
    return tail || "/";
  }

  return { internalPath, publicPath };
}

export function needsDepartmentPaths(pathname: string, companyPrefix: string) {
  const [first, tail] = splitPath(pathname);
  const prefixed = first.toLowerCase() === companyPrefix.toLowerCase();
  const path = prefixed ? tail : pathname;
  const [root, rest] = splitPath(path);
  const key = root.toLowerCase();
  return key === "departments" || (key === "dashboard" && (!rest || rest === "/"))
    || (!prefixed && !!root && !isStandalone(path, key) && !isBoardPathWithoutPrefix(path));
}
