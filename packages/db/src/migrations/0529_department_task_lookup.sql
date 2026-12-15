CREATE INDEX CONCURRENTLY IF NOT EXISTS "issues_company_department_idx" ON "issues" USING btree ("company_id","department_id");
