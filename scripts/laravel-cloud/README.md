# Paperclip approval backport

The Coliving Laravel Cloud application starts the published @paperclipai/server 2026.1207.0 package. The backport adds the private interactive approval workflow from pull request #1 to that release and carries no database migration.

Run `node scripts/laravel-cloud/apply-paperclip-approval.mjs` in the Laravel Cloud build after installing the pinned package into `.paperclip-release`. The installer checks the package and the original and resulting file hashes. It accepts a repeat install of the same backport and rejects a different package or a partial patch. The startup command continues to execute the same installed entry point.

After deployment, check `GET /api/companies/{companyId}/approvals/external-human-review` with an authorized board credential. The response must contain `external_human_review_v1`. To remove the backport, remove the installer step and rebuild the pinned package. Disable the OS approval bridge before reverting to a runtime without this capability.

The backport was compiled from the original release source at `89c6e38ad182962d6deb99f58580b822131316f2` with the approval changes from `31041d2989d030fdee1109b9ad17365de86d071f`. The approval source-issue lookup uses the December 7 release's UUID comparison.

## Departments

The same build command now applies the department overlay after approvals. It verifies the exact package versions, checksums, and archive contents before copying the overlay to the installed server, database package, shared package, and browser UI.

The department overlay was built from the same December 7 source revision. The accompanying source patch adapts the department changes to that release and retains the private approval behavior in the task route. It includes the production migration journal for the pinned baseline. To rebuild, apply the source patch with `git apply --unidiff-zero` to a clean checkout of that revision, install workspace dependencies from its lockfile, compile the shared and DB packages, and build the UI with Vite. Use the server TypeScript emit-only build for the overlay. The generated task route expects the approval service already installed by the approval backport. The archive contains the changed runtime files and browser assets. The manifest records the hashes before and after applying the overlay.

Startup applies the department migrations through Paperclip's migration runner. Verify that the department table, nullable task reference, and concurrent lookup index are installed. Then check the department settings form and the approval capability endpoint. A rollback to the approval-only release can leave the additive department schema in place.

The Tasks redesign updates the overlay's browser build and bundled fonts. It carries forward the existing server, shared, and database files without changes. After deployment, verify that Tasks loads the new stylesheet and fonts, and check the department task list, project board, and read-only member preview.

The unified theme and board scrolling update only the browser assets. Verify the palette on Members and Invites and on Decisions. On the department dashboard, switch All tasks to Board and confirm that the columns scroll while the toolbar stays in place.

## Coliving workspace settings

The pinned release installer gives Codex runs with a blank model the Coliving fallback `gpt-6.2-sol`. It uses Medium thinking when the run has no explicit thinking effort. Verify a new Codex agent with the model picker left at **Default** by checking the requested and reported models on a completed run.

The installer also adds the [GPT-6.2 Sol rate](https://developers.openai.com/api/docs/models/gpt-6.2-sol) to the pinned Codex rate card. Before promoting a future fallback model, check a completed API-key run for a numeric estimated cost and `rate_card` provenance.

The deployment compacts repeated automatic retry notices and equivalent automatic recovery records in continuation prompts. It keeps the latest record in each group, records linked to the current request, and all human decisions. The task history stays intact. Verify the retry's `adapter.invoke` prompt metrics and check that the original task can still show its full history.

## External OIDC sign-in

The installer applies the OIDC overlay after the existing approval, department,
and Codex overlays. It checks the pinned server version and every input and output
checksum. A partial or unexpected installation fails instead of overwriting it.
The overlay is inactive until the OIDC settings are configured and enabled.
The bundled sign-in page uses the Coliving account layout on desktop and mobile.

To rebuild, start with source revision `89c6e38ad182962d6deb99f58580b822131316f2`.
Apply the department source patch and the approval changes for
`server/src/services/issue-approvals.ts` and
`server/src/lib/external-human-review.ts` from PR #1. Then apply
`paperclip-2026.1207.0-oidc.source.patch` with `git apply --unidiff-zero`. Build shared and database packages,
the runner, and the server TypeScript output. Build the UI with the Coliving
settings below. The OIDC archive contains the changed server files and new or
changed UI files; its manifest records hashes from the existing production
overlays and the rebuilt output. Re-run the focused OIDC and live-events tests,
and test the complete installer twice against a clean copy of the pinned package.

Configure the My OAuth client, selected users, provider-subject account links,
and a recovery path before enabling this overlay. Verify selected-user sign-in,
non-selected-user denial, old-session denial, public sign-up denial, and the
existing approval and department workflows after deployment. Restoring the
previous build removes this overlay; restore the previous authentication settings
in the same rollback and keep public registration disabled.

Build the overlay UI with these deployment settings. Keep the template file on the deployment side so organizations using the shared application do not receive Coliving's project names.

```sh
VITE_PAPERCLIP_SINGLE_COMPANY_PREFIX=COL \
VITE_PAPERCLIP_COLIVING_WORDMARK=true \
VITE_PAPERCLIP_DEPARTMENT_PROJECT_TEMPLATE="$(cat scripts/laravel-cloud/department-project-template.json)" \
pnpm --filter @paperclipai/ui build
```

Use the template file from the Coliving checkout when building in a separate pinned-release checkout. It adds empty projects through the owner-only department batch API. After startup, verify the project and slug migrations, open `/engineering/inbox`, and confirm that the old department link redirects and `/settings` opens organization settings.

## Engineering daily tasks

Today's Tasks appears below the task list on the Engineering dashboard. Team members with edit access can add open tasks assigned to them from Engineering projects, run one timer at a time, log minutes, and record blockers. Marking the original task Done records the completion on the assignee's plan for that date. Dates and timer cutoffs use Europe/Oslo. The Engineering manager and company owners can review shared work by person and date.

The overlay includes the additive daily task table and an issue-status trigger installed by Paperclip's startup migrations. Before promoting a build, test it against a database from the previous overlay. Confirm that an existing task still loads, adding a daily entry works, and marking the original task Done records completion. The previous release can still use the database with the additive schema in place.
