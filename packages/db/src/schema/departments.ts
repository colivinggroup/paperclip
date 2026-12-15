import { index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { agents } from "./agents.js";
import { companies } from "./companies.js";
import { projects } from "./projects.js";

export const departments = pgTable("departments", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  slug: text("slug").notNull().default(""),
  managerUserId: text("manager_user_id"),
  leadAgentId: uuid("lead_agent_id").references(() => agents.id, { onDelete: "set null" }),
  memberUserIds: jsonb("member_user_ids").$type<string[]>().notNull().default([]),
  botAgentIds: jsonb("bot_agent_ids").$type<string[]>().notNull().default([]),
  revision: integer("revision").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("departments_company_slug_uq").on(table.companyId, table.slug),
  uniqueIndex("departments_company_name_uq").on(table.companyId, sql`lower(${table.name})`),
]);

export const departmentProjects = pgTable("department_projects", {
  projectId: uuid("project_id").primaryKey().references(() => projects.id, { onDelete: "cascade" }),
  departmentId: uuid("department_id").notNull().references(() => departments.id, { onDelete: "cascade" }),
  initialName: text("initial_name").notNull(),
}, (table) => [
  index("department_projects_department_idx").on(table.departmentId),
]);
