CREATE TABLE IF NOT EXISTS "department_projects" (
  "project_id" uuid PRIMARY KEY CONSTRAINT "department_projects_project_id_projects_id_fk" REFERENCES "projects" ("id") ON DELETE CASCADE,
  "department_id" uuid NOT NULL CONSTRAINT "department_projects_department_id_departments_id_fk" REFERENCES "departments" ("id") ON DELETE CASCADE,
  "initial_name" text NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "department_projects_department_idx" ON "department_projects" ("department_id");
