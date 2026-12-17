// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router-dom";
import { expect, it, vi } from "vitest";
import type { Department } from "@paperclipai/shared";
import { DepartmentNavigation } from "./DepartmentNavigation";

vi.mock("@/lib/router", async () => {
  const { useLocation } = await import("react-router-dom");
  return { useLocation };
});
vi.mock("./SidebarNavItem", () => ({
  SidebarNavItem: ({ to, label }: { to: string; label: string }) => <a href={to}>{label}</a>,
}));
vi.mock("@/context/CompanyContext", () => ({ useCompany: () => ({}) }));
vi.mock("@/hooks/useDepartmentProjects", () => ({
  useDepartmentProjects: () => ({
    data: { canCreate: true, projects: [{ id: "bugs", name: "Bugs", visibility: "open" }] },
  }),
}));

function CurrentPath() {
  return <output>{useLocation().pathname}</output>;
}

it.each([
  { defaultDepartment: false, otherDepartment: false },
  { defaultDepartment: true, otherDepartment: false },
  { defaultDepartment: true, otherDepartment: true },
])("toggles department submenus with directory options %j", async ({ defaultDepartment, otherDepartment }) => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const actEnvironment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const previousActEnvironment = actEnvironment.IS_REACT_ACT_ENVIRONMENT;
  actEnvironment.IS_REACT_ACT_ENVIRONMENT = true;
  const department: Department = {
    id: "5d9a3ba3-f852-485c-acea-2ee2fdd73178", name: "Engineering", revision: 0,
    leadAgentId: null, managerUserId: null, memberUserIds: [], botAgentIds: [],
  };
  const finance = { ...department, id: "85b586fc-4479-44df-af4d-e18ceeca9448", name: "Finance" };
  const base = `/departments/${department.id}`;
  try {
    await act(async () => root.render(
      <MemoryRouter initialEntries={[`${base}/mine`]}>
        <DepartmentNavigation directory={{
          departments: otherDepartment ? [department, finance] : [department],
          canManage: otherDepartment,
          defaultDepartmentId: defaultDepartment ? department.id : null,
        }} companyId="company" />
        <CurrentPath />
      </MemoryRouter>,
    ));
    const toggle = container.querySelector<HTMLButtonElement>('button[aria-label="Collapse Engineering"]')!;
    const panel = document.getElementById(toggle.getAttribute("aria-controls")!)!;
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(panel.textContent).toContain("Projects");
    expect(toggle.parentElement?.querySelector(`a[href="${base}"]`)?.textContent).toBe("Engineering");
    expect(toggle.closest("a")).toBeNull();

    await act(async () => toggle.click());
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(panel.hidden).toBe(true);
    expect(panel.textContent).toBe("");

    await act(async () => toggle.click());
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(panel.hidden).toBe(false);
    expect(panel.textContent).toContain("My tasks");

    const projectsToggle = panel.querySelector<HTMLButtonElement>('button[aria-label="Collapse projects"]')!;
    const projectsPanel = document.getElementById(projectsToggle.getAttribute("aria-controls")!)!;
    expect(projectsPanel.textContent).toContain("Bugs");
    await act(async () => projectsToggle.click());
    expect(projectsToggle.getAttribute("aria-expanded")).toBe("false");
    expect(projectsPanel.hidden).toBe(true);
    expect(panel.hidden).toBe(false);
    expect(panel.querySelector('button[aria-label="Add project"]')).not.toBeNull();
    await act(async () => projectsToggle.click());
    expect(projectsPanel.hidden).toBe(false);
    expect(projectsPanel.textContent).toContain("Bugs");

    if (otherDepartment) {
      const financeToggle = container.querySelector<HTMLButtonElement>('button[aria-label="Expand Finance"]')!;
      const financePanel = document.getElementById(financeToggle.getAttribute("aria-controls")!)!;
      await act(async () => financeToggle.click());
      expect(financePanel.hidden).toBe(false);
      expect(panel.hidden).toBe(false);
      await act(async () => financeToggle.click());
      expect(financePanel.hidden).toBe(true);
      expect(panel.hidden).toBe(false);
    }
    expect(container.querySelector("output")?.textContent).toBe(`${base}/mine`);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    actEnvironment.IS_REACT_ACT_ENVIRONMENT = previousActEnvironment;
  }
});
