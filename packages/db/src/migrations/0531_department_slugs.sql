-- paperclip:migration-compat online_compatible: Older writers omit the new slug and the trigger fills it before uniqueness is checked. This backfills only the department directory and bounds the table-lock wait and migration statements.
SET LOCAL lock_timeout = '2s';
--> statement-breakpoint
SET LOCAL statement_timeout = '20s';
--> statement-breakpoint
ALTER TABLE "departments" ADD COLUMN IF NOT EXISTS "slug" text DEFAULT '' NOT NULL;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "allocate_department_slug"(target_company uuid, department_name text)
RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  base text;
  candidate text;
  suffix integer := 1;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('department-slug:' || target_company::text, 0));
  base := btrim(regexp_replace(lower(department_name), '[^a-z0-9]+', '-', 'g'), '-');
  IF base = '' THEN
    base := 'team';
  END IF;
  IF base = ANY (ARRAY[
    'activity','agents','api','apps','approvals','artifacts','assistant-connections','audit','auth',
    'board-chat','board-claim','budgets','chat-identity','chats','cli-auth','companies','company','costs',
    'dashboard','decisions','departments','design-guide','dev','docs','dot-connect','execution-workspaces',
    'goals','inbox','instance','invite','issues','mcp-connect','mcp-device','oauth-handoff','onboarding',
    'org','plugins','projects','records','responsibilities','routines','runs','search','settings','skills',
    'status','status-cards','tasks','teams-catalog','tests','timeline','tools','u','usage','ux-lab','workspaces'
  ]) OR EXISTS (SELECT FROM "companies" WHERE id = target_company AND lower(issue_prefix) = base) THEN
    base := base || '-team';
  END IF;
  candidate := base;
  WHILE EXISTS (SELECT FROM "departments" WHERE company_id = target_company AND slug = candidate) LOOP
    suffix := suffix + 1;
    candidate := base || '-' || suffix::text;
  END LOOP;
  RETURN candidate;
END;
$$;
--> statement-breakpoint
DO $$
DECLARE
  department record;
BEGIN
  FOR department IN SELECT id, company_id, name FROM "departments"
    WHERE slug IS NULL OR slug = '' ORDER BY company_id, lower(name), id
  LOOP
    UPDATE "departments" SET slug = "allocate_department_slug"(department.company_id, department.name)
    WHERE id = department.id AND (slug IS NULL OR slug = '');
  END LOOP;
END;
$$;
--> statement-breakpoint
ALTER TABLE "departments" ALTER COLUMN "slug" SET DEFAULT '';
--> statement-breakpoint
ALTER TABLE "departments" ALTER COLUMN "slug" SET NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "departments_company_slug_uq" ON "departments" ("company_id", "slug");
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "set_department_slug"()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.slug IS NULL OR NEW.slug = '' THEN
    NEW.slug := "allocate_department_slug"(NEW.company_id, NEW.name);
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE TRIGGER "departments_slug_default" BEFORE INSERT ON "departments"
FOR EACH ROW EXECUTE FUNCTION "set_department_slug"();
