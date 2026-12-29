import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { departmentsIssueRouteDigest, installDepartments } from "./apply-paperclip-departments.mjs";
import { installCodexDefaults } from "./apply-paperclip-codex-defaults.mjs";
import { installSolPricing } from "./apply-paperclip-sol-pricing.mjs";
import { installContinuationCompaction } from "./apply-paperclip-continuation-compaction.mjs";
import { installOidc } from "./apply-paperclip-oidc.mjs";

// Laravel Cloud starts the published server, so ship this backport inside
// that installation while the deployment is pinned to the December 7 release.
const version = "2026.1207.0";
const artifact = `./paperclip-${version}-approval`;
const manifest = JSON.parse(readFileSync(new URL(`${artifact}.json`, import.meta.url), "utf8"));
const patch = fileURLToPath(new URL(`${artifact}.patch`, import.meta.url));
const root = path.resolve(process.argv[2] ?? ".paperclip-release/node_modules/@paperclipai/server");
const server = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
if (server.name !== "@paperclipai/server" || server.version !== version) {
  throw new Error(`The approval backport requires @paperclipai/server@${version}.`);
}

function digest(filename) {
  return existsSync(filename) ? createHash("sha256").update(readFileSync(filename)).digest("hex") : null;
}

const files = Object.entries(manifest);
const original = files.every(([name, hashes]) => digest(path.join(root, name)) === hashes.original);
const patched = files.every(([name, hashes]) => {
  const installed = digest(path.join(root, name));
  return installed === hashes.patched
    || (name === "dist/routes/issues.js" && installed === departmentsIssueRouteDigest());
});
if (patched) {
  console.log("The Paperclip approval backport is already installed.");
} else if (original) {
  const stage = mkdtempSync(path.join(tmpdir(), "paperclip-approval-"));
  try {
    for (const [name, hashes] of files) {
      const filename = path.join(stage, name);
      mkdirSync(path.dirname(filename), { recursive: true });
      if (hashes.original) writeFileSync(filename, readFileSync(path.join(root, name)));
    }

    execFileSync("git", ["apply", "--unidiff-zero", "--check", patch], { cwd: stage });
    execFileSync("git", ["apply", "--unidiff-zero", patch], { cwd: stage });

    if (!files.every(([name, hashes]) => digest(path.join(stage, name)) === hashes.patched)) {
      throw new Error("The staged approval backport did not match its expected checksums.");
    }
    for (const [name] of files) writeFileSync(path.join(root, name), readFileSync(path.join(stage, name)));
    console.log("Installed the Paperclip approval backport.");
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
} else {
  throw new Error("The installed Paperclip server differs from the pinned release and backport.");
}

installDepartments(root);
installCodexDefaults(root);
installSolPricing(root);
installContinuationCompaction(root);
installOidc(root);
