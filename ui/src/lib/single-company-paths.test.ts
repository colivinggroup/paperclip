import { describe, expect, it } from "vitest";
import { needsDepartmentPaths, singleCompanyPaths } from "./single-company-paths";

const engineering = { id: "5d9a3ba3-f852-485c-acea-2ee2fdd73178", slug: "engineering" };
const paths = singleCompanyPaths("COL", [engineering, { id: "reserved", slug: "settings" }]);

describe("single-company URLs", () => {
  it("maps department pages bidirectionally without exposing the department ID", () => {
    for (const tail of ["", "/inbox", "/mine", "/reports", "/projects/a-project"]) {
      const scoped = `/COL/departments/${engineering.id}${tail}`;
      const clean = `/engineering${tail}`;
      expect(paths.internalPath(clean)).toBe(scoped);
      expect(paths.publicPath(scoped)).toBe(clean);
    }
    expect(paths.internalPath("/Engineering/inbox")).toBe(`/COL/departments/${engineering.id}/inbox`);
  });

  it("keeps reserved company and standalone pages ahead of department slugs", () => {
    expect(paths.internalPath("/settings")).toBe("/COL/company/settings");
    expect(paths.internalPath("/settings/connections")).toBe("/COL/company/settings/connections");
    expect(paths.publicPath("/COL/company/settings/connections")).toBe("/settings/connections");
    expect(paths.internalPath("/dashboard")).toBe("/COL/departments");
    expect(paths.publicPath("/COL/departments")).toBe("/dashboard");
    for (const path of ["/chats", "/decisions", "/issues/COL-123"]) {
      expect(paths.internalPath(path)).toBe(`/COL${path}`);
      expect(paths.publicPath(`/COL${path}`)).toBe(path);
    }
    for (const path of ["/auth", "/api/session", "/oauth-handoff", "/mcp-device", "/invite/a-token"]) {
      expect(paths.internalPath(path)).toBe(path);
    }
  });

  it("waits for the department directory only on paths whose mapping needs it", () => {
    expect(needsDepartmentPaths("/engineering/inbox", "COL")).toBe(true);
    expect(needsDepartmentPaths(`/COL/departments/${engineering.id}/inbox`, "COL")).toBe(true);
    expect(needsDepartmentPaths("/settings", "COL")).toBe(false);
    expect(needsDepartmentPaths("/chats", "COL")).toBe(false);
  });
});
