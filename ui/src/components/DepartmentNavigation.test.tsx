// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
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
vi.mock("./DepartmentProjectsNav", () => ({ DepartmentProjectsNav: () => <span>Projects</span> }));

it("collapses and reopens the active department without navigating away", async () => {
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
  const base = `/departments/${department.id}`;
  try {
    await act(async () => root.render(
      <MemoryRouter initialEntries={[`${base}/mine`]}>
        <DepartmentNavigation directory={{ departments: [department], canManage: true, defaultDepartmentId: null }} companyId="company" />
      </MemoryRouter>,
    ));
    const toggle = container.querySelector("button[aria-expanded]") as HTMLButtonElement;
    const panel = document.getElementById(toggle.getAttribute("aria-controls")!)!;
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(panel.textContent).toContain("Projects");
    expect(container.querySelector(`a[href="${base}"]`)?.textContent).toBe("Engineering");
    expect(toggle.closest("a")).toBeNull();

    await act(async () => toggle.click());
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(panel.hidden).toBe(true);
    expect(panel.textContent).toBe("");

    await act(async () => toggle.click());
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(panel.hidden).toBe(false);
    expect(panel.textContent).toContain("My tasks");
  } finally {
    await act(async () => root.unmount());
    container.remove();
    actEnvironment.IS_REACT_ACT_ENVIRONMENT = previousActEnvironment;
  }
});
