import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { oidcOverlayFiles } from "./apply-paperclip-oidc.mjs";

const version = "2026.1207.0";
const artifact = `./paperclip-${version}-departments`;
const manifest = JSON.parse(readFileSync(new URL(`${artifact}.json`, import.meta.url), "utf8"));
const archive = fileURLToPath(new URL(`${artifact}.tar.gz`, import.meta.url));

function digest(filename) {
  return existsSync(filename) ? createHash("sha256").update(readFileSync(filename)).digest("hex") : null;
}

export function departmentsIssueRouteDigest() {
  return manifest.files["server/dist/routes/issues.js"].patched;
}

export function installDepartments(serverRoot) {
  const packageRoot = path.dirname(serverRoot);
  const packages = Object.fromEntries(["server", "db", "shared"].map((name) => {
    const root = name === "server" ? serverRoot : [
      path.join(serverRoot, "node_modules", "@paperclipai", name),
      path.join(packageRoot, name),
    ].find((candidate) => existsSync(path.join(candidate, "package.json")));
    const installed = root && JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
    if (installed?.name !== `@paperclipai/${name}` || installed.version !== version) {
      throw new Error(`The department backport requires @paperclipai/${name}@${version}.`);
    }
    return [name, root];
  }));
  const destination = (filename) => {
    const [name, ...parts] = filename.split("/");
    return path.join(packages[name], ...parts);
  };
  const files = Object.entries(manifest.files);
  const oidcFiles = oidcOverlayFiles();
  const oidcInstalled = Object.entries(oidcFiles).every(([name, hashes]) => digest(destination(name)) === hashes.patched);
  if (files.every(([name, hashes]) => digest(destination(name)) === hashes.patched
    || (oidcInstalled && oidcFiles[name] && digest(destination(name)) === oidcFiles[name].patched))) {
    console.log("The Paperclip department backport is already installed.");
    return;
  }
  if (!files.every(([name, hashes]) => digest(destination(name)) === hashes.original)) {
    throw new Error("The installed Paperclip packages differ from the pinned release and approval backport.");
  }
  if (digest(archive) !== manifest.archive) {
    throw new Error("The Paperclip department archive did not match its checksum.");
  }
  const stage = mkdtempSync(path.join(tmpdir(), "paperclip-departments-"));
  try {
    execFileSync("tar", ["-xzf", archive, "-C", stage]);
    if (!files.every(([name, hashes]) => digest(path.join(stage, name)) === hashes.patched)) {
      throw new Error("The staged Paperclip department files did not match their checksums.");
    }
    for (const [name] of files) {
      const filename = destination(name);
      mkdirSync(path.dirname(filename), { recursive: true });
      copyFileSync(path.join(stage, name), filename);
    }
    console.log("Installed the Paperclip department backport.");
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}
