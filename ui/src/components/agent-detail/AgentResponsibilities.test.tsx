import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Goal } from "@paperclipai/shared";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { queryKeys } from "@/lib/queryKeys";
import { AgentResponsibilities } from "./AgentResponsibilities";

vi.mock("@/context/CompanyContext", () => ({
  useCompany: () => ({ selectedCompany: { issuePrefix: "COL" } }),
}));

const payments = { id: "payments", companyId: "company", capabilities: "Review reconciliation exceptions." };
const reconciliation: Goal = {
  id: "reconciliation",
  companyId: "company",
  ownerAgentId: "payments",
  parentId: "company-goal",
  level: "agent",
  status: "planned",
  title: "Triage exceptions within one business day",
  description: "Triage at least 95% of new exceptions within one business day.",
  createdAt: new Date(0),
  updatedAt: new Date(0),
};

function render(agent: typeof payments, goals: Goal[]) {
  const client = new QueryClient();
  client.setQueryData(queryKeys.goals.list(agent.companyId), goals);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AgentResponsibilities agent={agent} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("AgentResponsibilities", () => {
  it("shows a job description and the agent's linked goal and measurement", () => {
    const html = render(payments, [
      reconciliation,
      { ...reconciliation, id: "company-goal", ownerAgentId: null, title: "Company goal" },
      { ...reconciliation, id: "another-goal", ownerAgentId: "other", title: "Other agent goal" },
      { ...reconciliation, id: "foreign-goal", companyId: "another-company", title: "Other company goal" },
    ]);
    expect(html).toContain("Review reconciliation exceptions.");
    expect(html).toContain('href="/COL/goals/reconciliation"');
    expect(html).toContain(reconciliation.title);
    expect(html).toContain(">planned<");
    expect(html).toContain("at least 95%");
    expect(html).not.toContain("Company goal");
    expect(html).not.toContain("Other agent goal");
    expect(html).not.toContain("Other company goal");
  });

  it("shows empty states for a bot without a description or an assigned goal", () => {
    const html = render({ ...payments, id: "bot", capabilities: " " }, [reconciliation]);
    expect(html).toContain("No job description yet.");
    expect(html).toContain("No goals assigned.");
    expect(html).not.toContain(reconciliation.title);
  });
});
