import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { queryKeys } from "@/lib/queryKeys";
import { DepartmentDashboardRosters } from "./DepartmentDashboardRosters";

vi.mock("@/context/CompanyContext", () => ({
  useCompany: () => ({ selectedCompany: { issuePrefix: "COL" } }),
}));

const companyId = "company";
const lead = {
  id: "lead", companyId, name: "Nina", urlKey: "nina", role: "general",
  title: "Lead Support Agent", status: "paused",
};
const specialist = {
  ...lead, id: "specialist", name: "Resident Support Agent", urlKey: "resident-support",
  title: "Resident Support Agent", metadata: { colivingRoster: { type: "specialist" } },
};
const bot = {
  ...lead, id: "triage", name: "Booking Intake", urlKey: "booking-intake", title: "Booking Intake",
  metadata: { colivingRoster: { type: "bot" } },
};
const legacyBot = { ...lead, id: "writer", name: "Draft Writer Bot", title: "Response drafting", urlKey: "draft-writer" };

describe("DepartmentDashboardRosters", () => {
  it("groups people and agents in Team while keeping only bots in Bots", () => {
    const client = new QueryClient();
    client.setQueryData(queryKeys.agents.list(companyId), [
      lead, specialist, bot, legacyBot,
      { ...lead, id: "outside", name: "Other department" },
      { ...bot, id: "foreign", companyId: "foreign", name: "Other company" },
      { ...bot, id: "terminated", status: "terminated", name: "Former bot" },
    ]);
    const html = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <DepartmentDashboardRosters companyId={companyId}
            agentIds={["lead", "specialist", "triage", "writer", "foreign", "terminated"]}
            people={[{ id: "manager", name: "Joyce Mendoza" }]} managerId="manager" leadAgentId="lead" />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const [team, bots] = html.split('aria-label="Bots"');
    expect(team).toContain('aria-label="Team"');
    expect(team).toContain("Joyce Mendoza");
    expect(team).toContain('href="/COL/agents/nina/overview"');
    expect(team).toContain('href="/COL/agents/resident-support/overview"');
    expect(team).not.toContain("Booking Intake");
    expect(bots).toContain('href="/COL/agents/booking-intake/overview"');
    expect(bots).toContain('href="/COL/agents/draft-writer/overview"');
    expect(bots).not.toContain("Resident Support Agent");
    expect(html.match(/data-slot="agent-avatar"/g)).toHaveLength(4);
    expect(html).not.toContain("Other department");
    expect(html).not.toContain("Other company");
    expect(html).not.toContain("Former bot");
  });
});
