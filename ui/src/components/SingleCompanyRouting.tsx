import { useContext, useEffect, useMemo, type ReactNode } from "react";
import { UNSAFE_LocationContext, UNSAFE_NavigationContext, type To } from "react-router-dom";
import { useAccountIdentity } from "@/api/companies-query";
import { useCompany } from "@/context/CompanyContext";
import { useDepartments } from "@/hooks/useDepartments";
import { needsDepartmentPaths, singleCompanyPaths } from "@/lib/single-company-paths";
import { PaperclipLoading } from "./AnimatedPaperclipIcon";

/**
 * Keep the board's scoped routes and permission gates while exposing short URLs
 * when this installation has only one company. The navigator writes the public
 * path and route matching still receives the company's normal internal path.
 */
export function SingleCompanyRouting({ children }: { children: ReactNode }) {
  const { companies, loading } = useCompany();
  const account = useAccountIdentity();
  const configuredPrefix = import.meta.env.VITE_PAPERCLIP_SINGLE_COMPANY_PREFIX?.trim().toUpperCase();
  const company = !loading && companies.length === 1 && companies[0]?.status !== "archived"
    && companies[0]?.issuePrefix.toUpperCase() === configuredPrefix ? companies[0] : undefined;
  const companyPrefix = company?.issuePrefix;
  const departments = useDepartments(company?.id);
  const locationContext = useContext(UNSAFE_LocationContext);
  const navigationContext = useContext(UNSAFE_NavigationContext);
  const { location } = locationContext;
  const { navigator } = navigationContext;
  // A short department URL otherwise matches the company index before the bootstrap
  // resolves, and the company index can redirect it to a different page.
  const needsDirectory = configuredPrefix && needsDepartmentPaths(location.pathname, configuredPrefix);
  const waiting = Boolean(needsDirectory && ((loading && !account.failed) || (companyPrefix && departments.isPending)));
  const paths = useMemo(() => companyPrefix ? singleCompanyPaths(companyPrefix, departments.data?.departments ?? []) : null,
    [companyPrefix, departments.data?.departments]);
  const routedLocation = useMemo(() => paths ? {
    ...locationContext,
    location: { ...location, pathname: paths.internalPath(location.pathname) },
  } : locationContext, [paths, locationContext, location]);

  const routedNavigation = useMemo(() => {
    if (!paths) return navigationContext;
    const publicTarget = (to: To): To => {
      if (typeof to === "string") {
        const end = to.search(/[?#]/);
        if (end === -1) return paths.publicPath(to);
        return paths.publicPath(to.slice(0, end)) + to.slice(end);
      }
      return to.pathname ? { ...to, pathname: paths.publicPath(to.pathname) } : to;
    };
    return {
      ...navigationContext,
      navigator: {
        ...navigator,
        createHref: (to: To) => navigator.createHref(publicTarget(to)),
        push: (to: To, state?: unknown, opts?: Parameters<typeof navigator.push>[2]) =>
          navigator.push(publicTarget(to), state, opts),
        replace: (to: To, state?: unknown, opts?: Parameters<typeof navigator.replace>[2]) =>
          navigator.replace(publicTarget(to), state, opts),
      },
    };
  }, [navigationContext, navigator, paths]);

  useEffect(() => {
    if (!paths || waiting) return;
    const canonicalPath = paths.publicPath(routedLocation.location.pathname);
    if (canonicalPath !== location.pathname) {
      navigator.replace({ pathname: canonicalPath, search: location.search, hash: location.hash }, location.state);
    }
  }, [paths, waiting, navigator, location, routedLocation]);

  if (waiting) return <PaperclipLoading />;
  return (
    <UNSAFE_NavigationContext.Provider value={routedNavigation}>
      <UNSAFE_LocationContext.Provider value={routedLocation}>
        {children}
      </UNSAFE_LocationContext.Provider>
    </UNSAFE_NavigationContext.Provider>
  );
}
