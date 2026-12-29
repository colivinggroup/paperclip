import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

// This deployment uses the December 7 server package. Apply the fallback
// after run-level overrides have been resolved and before AI setup.
const originalDigest = "6849a43e9bef3ae0d0ea86b21a19f0ffd58f6c62c76c8d306a5d41001747019b";
const anchor = "    onFailureSecretsResolved(() => collectRunFailureSecretValues(resolvedConfig.env, secretKeys));";
const defaults = `    if (!persistedNativeExecutionInput && !isCloudTrial
        && agentHarnessType(agent.adapterType, resolvedConfig) === "codex_local"
        && !(typeof resolvedConfig.model === "string" && resolvedConfig.model.trim())) {
        resolvedConfig.model = "gpt-6.2-sol";
        const effortFields = ["modelReasoningEffort", "reasoningEffort", "thinkingEffort", "effort"];
        if (!effortFields.some((field) => typeof resolvedConfig[field] === "string" && resolvedConfig[field].trim())) {
            resolvedConfig.modelReasoningEffort = "medium";
        }
    }
`;
const previousDefaults = defaults.replace('"gpt-6.2-sol"', '"gpt-6.1-sol"');

export function installCodexDefaults(serverRoot) {
  const filename = path.join(serverRoot, "dist/services/heartbeat/execution-configuration.js");
  const source = readFileSync(filename, "utf8");
  const original = source.replace(defaults + anchor, anchor).replace(previousDefaults + anchor, anchor);
  const digest = createHash("sha256").update(original).digest("hex");
  if (digest !== originalDigest || original.split(anchor).length !== 2) {
    throw new Error("The Codex defaults require the pinned Paperclip execution configuration.");
  }
  const patched = original.replace(anchor, defaults + anchor);
  if (source !== patched) writeFileSync(filename, patched);
  console.log("Verified the Paperclip Codex fallback model and thinking effort.");
}
