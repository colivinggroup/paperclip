import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DepartmentRoster } from "./DepartmentRoster";

describe("DepartmentRoster", () => {
  it("lists team members alphabetically and labels the manager", () => {
    const html = renderToStaticMarkup(<DepartmentRoster title="Team"
      members={[{ id: "manager", name: "Zara Ford" }, { id: "member", name: "Ali Harris" }]}
      role={{ id: "manager", label: "Manager" }}
      emptyMessage="No team members to show." />);
    expect(html).toContain('aria-label="Team"');
    expect(html.indexOf("Ali Harris")).toBeLessThan(html.indexOf("Zara Ford"));
    expect(html.split("<li").filter((row) => row.includes(">Manager<"))).toEqual([
      expect.stringContaining("Zara Ford"),
    ]);
  });

  it("uses the empty message for each roster", () => {
    const html = renderToStaticMarkup(<DepartmentRoster title="Team" members={[]}
      role={{ id: null, label: "Manager" }} emptyMessage="No team members to show." />);
    expect(html).toContain("No team members to show.");
    expect(html).not.toContain(">Manager<");
  });
});
