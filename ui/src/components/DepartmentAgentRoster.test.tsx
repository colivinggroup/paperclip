import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { queryKeys } from "@/lib/queryKeys";
import { DepartmentAgentRoster } from "./DepartmentAgentRoster";

vi.mock("@/context/CompanyContext", () => ({
  useCompany: () => ({ selectedCompany: { issuePrefix: "COL" } }),
}));

const companyId = "company";
const lead = {
  id: "lead", companyId, name: "Nina", urlKey: "nina", role: "general",
  title: "Lead Support Agent", status: "paused",
};
const bot = {
  id: "triage", companyId, name: "Booking Triage Bot", urlKey: "booking-triage-bot", role: "general",
  title: "Booking Triage Bot", status: "idle", metadata: { colivingRoster: { type: "bot" } },
};

describe("DepartmentAgentRoster", () => {
  it("links authorized department agents by profile and displays avatars and roles", () => {
    const client = new QueryClient();
    client.setQueryData(queryKeys.agents.list(companyId), [
      lead, bot,
      { ...lead, id: "other", name: "Other department" },
      { ...bot, id: "foreign", companyId: "foreign", name: "Other company" },
      { ...bot, id: "terminated", status: "terminated", name: "Former bot" },
    ]);
    const html = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <DepartmentAgentRoster companyId={companyId} agentIds={["lead", "triage", "foreign", "terminated"]} />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(html).toContain('href="/COL/agents/nina/overview"');
    expect(html).toContain("Lead Support Agent");
    expect(html).toContain('href="/COL/agents/booking-triage-bot/overview"');
    expect(html).toContain(">Bot<");
    expect(html.match(/data-slot="agent-avatar"/g)).toHaveLength(2);
    expect(html).not.toContain("Other department");
    expect(html).not.toContain("Other company");
    expect(html).not.toContain("Former bot");
  });
});
