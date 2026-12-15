# Paperclip approval backport

The Coliving Laravel Cloud application starts the published @paperclipai/server 2026.1207.0 package. The backport adds the private interactive approval workflow from pull request #1 to that release and carries no database migration.

Run `node scripts/laravel-cloud/apply-paperclip-approval.mjs` in the Laravel Cloud build after installing the pinned package into `.paperclip-release`. The installer checks the package and the original and resulting file hashes. It accepts a repeat install of the same backport and rejects a different package or a partial patch. The startup command continues to execute the same installed entry point.

After deployment, check `GET /api/companies/{companyId}/approvals/external-human-review` with an authorized board credential. The response must contain `external_human_review_v1`. To remove the backport, remove the installer step and rebuild the pinned package. Disable the OS approval bridge before reverting to a runtime without this capability.

The backport was compiled from the original release source at `89c6e38ad182962d6deb99f58580b822131316f2` with the approval changes from `31041d2989d030fdee1109b9ad17365de86d071f`. The approval source-issue lookup uses the December 7 release's UUID comparison.
