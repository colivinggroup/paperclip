-- paperclip:migration-compat online_compatible: Adds a new table. The issue trigger records only existing daily entries and makes no changes to issue rows. A lock timeout bounds trigger installation.
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "department_daily_tasks" (
	"company_id" uuid NOT NULL REFERENCES "public"."companies"("id") ON DELETE CASCADE,
	"department_id" uuid NOT NULL REFERENCES "public"."departments"("id") ON DELETE CASCADE,
	"day" date NOT NULL,
	"user_id" text NOT NULL,
	"issue_id" uuid NOT NULL REFERENCES "public"."issues"("id") ON DELETE CASCADE,
	"logged_seconds" integer DEFAULT 0 NOT NULL,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"blocker" text,
	"blocked_during_day" boolean DEFAULT false NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "department_daily_tasks_company_id_department_id_day_user_id_issue_id_pk" PRIMARY KEY("company_id","department_id","day","user_id","issue_id"),
	CONSTRAINT "department_daily_tasks_seconds_check" CHECK ("department_daily_tasks"."logged_seconds" between 0 and 90000)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "department_daily_tasks_issue_day_idx" ON "department_daily_tasks" USING btree ("issue_id","day");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "department_daily_tasks_timer_uq" ON "department_daily_tasks" USING btree ("company_id","user_id","day") WHERE "department_daily_tasks"."started_at" is not null;

--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."record_department_daily_task_status"() RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  event_time timestamptz := CASE
    WHEN NEW.status = 'done' THEN coalesce(NEW.completed_at, statement_timestamp())
    ELSE statement_timestamp()
  END;
  event_day date := (event_time AT TIME ZONE 'Europe/Oslo')::date;
BEGIN
  IF NEW.status = 'blocked' THEN
    UPDATE "public"."department_daily_tasks"
    SET "blocked_during_day" = true, "revision" = "revision" + 1
    WHERE "company_id" = NEW.company_id AND "issue_id" = NEW.id AND "day" = event_day
      AND "user_id" = NEW.assignee_user_id AND NOT "blocked_during_day";
  ELSE
    UPDATE "public"."department_daily_tasks"
    SET "completed_at" = CASE
          WHEN "user_id" = NEW.assignee_user_id THEN coalesce("completed_at", event_time)
          ELSE "completed_at"
        END,
        "logged_seconds" = least(90000, "logged_seconds" + greatest(0,
          coalesce(floor(extract(epoch FROM (event_time - "started_at")))::int, 0))),
        "started_at" = NULL,
        "revision" = "revision" + 1
    WHERE "company_id" = NEW.company_id AND "issue_id" = NEW.id AND "day" = event_day
      AND ("user_id" = NEW.assignee_user_id OR "started_at" IS NOT NULL);
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE TRIGGER "department_daily_task_status"
AFTER UPDATE OF "status" ON "public"."issues"
FOR EACH ROW
WHEN (OLD.status IS DISTINCT FROM NEW.status AND NEW.status IN ('done', 'blocked'))
EXECUTE FUNCTION "public"."record_department_daily_task_status"();
