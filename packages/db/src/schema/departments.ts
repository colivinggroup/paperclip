import { integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { agents } from "./agents.js";
import { companies } from "./companies.js";

export const departments = pgTable("departments", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  managerUserId: text("manager_user_id"),
  leadAgentId: uuid("lead_agent_id").references(() => agents.id, { onDelete: "set null" }),
  memberUserIds: jsonb("member_user_ids").$type<string[]>().notNull().default([]),
  botAgentIds: jsonb("bot_agent_ids").$type<string[]>().notNull().default([]),
  revision: integer("revision").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("departments_company_name_uq").on(table.companyId, sql`lower(${table.name})`),
]);
