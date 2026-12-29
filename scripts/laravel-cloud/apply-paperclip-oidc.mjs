import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const version = "2026.1207.0";
const manifest = JSON.parse(readFileSync(new URL(`./paperclip-${version}-oidc.json`, import.meta.url), "utf8"));
const archive = fileURLToPath(new URL(`./paperclip-${version}-oidc.tar.gz`, import.meta.url));
const digest = (filename) => existsSync(filename) ? createHash("sha256").update(readFileSync(filename)).digest("hex") : null;

export function oidcOverlayFiles() {
  return manifest.files;
}

export function installOidc(serverRoot) {
  const server = JSON.parse(readFileSync(path.join(serverRoot, "package.json"), "utf8"));
  if (server.name !== "@paperclipai/server" || server.version !== version) throw new Error(`The OIDC backport requires @paperclipai/server@${version}.`);
  const files = Object.entries(manifest.files);
  const destination = (name) => {
    if (!name.startsWith("server/") || name.includes("..")) throw new Error("Invalid OIDC overlay path.");
    return path.join(serverRoot, name.slice("server/".length));
  };
  if (files.every(([name, hashes]) => digest(destination(name)) === hashes.patched)) {
    console.log("The Paperclip OIDC backport is already installed.");
    return;
  }
  if (!files.every(([name, hashes]) => digest(destination(name)) === hashes.original)) throw new Error("The installed Paperclip files differ from the expected OIDC baseline.");
  if (digest(archive) !== manifest.archive) throw new Error("The Paperclip OIDC archive did not match its checksum.");
  const stage = mkdtempSync(path.join(tmpdir(), "paperclip-oidc-"));
  try {
    execFileSync("tar", ["-xzf", archive, "-C", stage]);
    if (!files.every(([name, hashes]) => digest(path.join(stage, name)) === hashes.patched)) throw new Error("The staged Paperclip OIDC files did not match their checksums.");
    for (const [name] of files) {
      const filename = destination(name);
      mkdirSync(path.dirname(filename), { recursive: true });
      copyFileSync(path.join(stage, name), filename);
    }
    console.log("Installed the Paperclip OIDC backport.");
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}
