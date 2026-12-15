import { useCompany } from "../context/CompanyContext";
import { departmentHomePath, useDepartments } from "../hooks/useDepartments";
import { Navigate } from "@/lib/router";
import { QueryErrorState } from "@/components/QueryView";
import { useCompanyHomePath } from "@/hooks/useCompanyHomePath";

/**
 * Redirects to the company home (Dashboard, or Responsibilities when that
 * experiment is on). Renders nothing until the flag is known, so the user is
 * never sent to one home and then bounced to the other.
 *
 * `to` is company-relative; the router's `Navigate` applies the prefix.
 */
export function CompanyHomeRedirect() {
  const { path, loaded, error, retry } = useCompanyHomePath();
  const { selectedCompanyId } = useCompany();
  const directory = useDepartments(selectedCompanyId);
  if (error) return <QueryErrorState error={error} size="page" action="load your settings" onRetry={retry} />;
  if (!loaded || directory.isLoading) return null;
  return <Navigate to={departmentHomePath(directory.data) ?? path} replace />;
}
