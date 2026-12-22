import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const originalDigest = "3d423162c115460a2303e38ae64e0a697d5e354e058271f56e55ad8fc368b72f";
const anchor = '    "gpt-6.1-sol": ["2", "0.1", "2.5", "10"],';
const rate = '\n    "gpt-6.2-sol": ["2", "0.1", "2.5", "10"],';
const provenance = "            version: VERSION,";
const updatedProvenance = '            version: model === "gpt-6.2-sol" ? "openai-standard-2026-12-22" : VERSION,';

export function installSolPricing(serverRoot) {
  const filename = path.join(serverRoot, "dist/services/codex-pricing.js");
  const source = readFileSync(filename, "utf8");
  const original = source.replace(anchor + rate, anchor).replace(updatedProvenance, provenance);
  const digest = createHash("sha256").update(original).digest("hex");
  if (digest !== originalDigest || original.split(anchor).length !== 2 || original.split(provenance).length !== 2) {
    throw new Error("The GPT-6.2 Sol rate requires the pinned Paperclip Codex rate card.");
  }
  const patched = original.replace(anchor, anchor + rate).replace(provenance, updatedProvenance);
  if (source !== patched) writeFileSync(filename, patched);
  console.log("Verified GPT-6.2 Sol in the Paperclip Codex rate card.");
}
