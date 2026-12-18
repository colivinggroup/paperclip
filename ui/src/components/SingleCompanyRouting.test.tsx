import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SingleCompanyRouting } from "./SingleCompanyRouting";

const boot = vi.hoisted(() => ({
  company: {
    companies: [] as { id: string; status: string; issuePrefix: string }[],
    loading: true,
  },
  account: { failed: false },
  directory: { isPending: true, data: undefined as undefined | { departments: { id: string; slug: string }[] } },
}));
vi.mock("@/context/CompanyContext", () => ({ useCompany: () => boot.company }));
vi.mock("@/api/companies-query", () => ({ useAccountIdentity: () => boot.account }));
vi.mock("@/hooks/useDepartments", () => ({ useDepartments: () => boot.directory }));
vi.mock("./AnimatedPaperclipIcon", () => ({ PaperclipLoading: () => <span>Loading routes</span> }));

function RoutedPath() {
  return <span>{useLocation().pathname}</span>;
}

function render(path: string) {
  vi.stubEnv("VITE_PAPERCLIP_SINGLE_COMPANY_PREFIX", "COL");
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <SingleCompanyRouting><RoutedPath /></SingleCompanyRouting>
    </MemoryRouter>,
  );
}

afterEach(() => {
  boot.company = { companies: [], loading: true };
  boot.account.failed = false;
  boot.directory = { isPending: true, data: undefined };
  vi.unstubAllEnvs();
});

describe("single company department routes", () => {
  it("waits for the company and department before matching a cold Engineering URL", () => {
    expect(render("/engineering")).toContain("Loading routes");
    boot.company = { companies: [{ id: "company", status: "active", issuePrefix: "COL" }], loading: false };
    expect(render("/engineering")).toContain("Loading routes");
    boot.directory = { isPending: false, data: { departments: [{ id: "engineering-id", slug: "engineering" }] } };
    expect(render("/engineering")).toContain("/COL/departments/engineering-id");
  });

  it("allows sign-in and session error handling while the account is unresolved", () => {
    expect(render("/auth")).toContain("/auth");
    boot.account.failed = true;
    expect(render("/engineering")).toContain("/engineering");
  });
});
