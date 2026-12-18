import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { companies } from "./companies.js";
import { departments } from "./departments.js";
import { issues } from "./issues.js";

export const departmentDailyTasks = pgTable("department_daily_tasks", {
  companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
  departmentId: uuid("department_id").notNull().references(() => departments.id, { onDelete: "cascade" }),
  day: date("day").notNull(),
  userId: text("user_id").notNull(),
  issueId: uuid("issue_id").notNull().references(() => issues.id, { onDelete: "cascade" }),
  loggedSeconds: integer("logged_seconds").notNull().default(0),
  startedAt: timestamp("started_at", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  blocker: text("blocker"),
  blockedDuringDay: boolean("blocked_during_day").notNull().default(false),
  revision: integer("revision").notNull().default(0),
}, (table) => [
  primaryKey({ columns: [table.companyId, table.departmentId, table.day, table.userId, table.issueId] }),
  index("department_daily_tasks_issue_day_idx").on(table.issueId, table.day),
  uniqueIndex("department_daily_tasks_timer_uq").on(table.companyId, table.userId, table.day)
    .where(sql`${table.startedAt} is not null`),
  check("department_daily_tasks_seconds_check", sql`${table.loggedSeconds} between 0 and 90000`),
]);
