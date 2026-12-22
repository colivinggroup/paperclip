import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const originalDigest = "62fe9818225c27a9b0452b56eb647d2dc11c3b94bac423e092c45dc25ac12a17";
const anchor = `        const continuation = resumedSession && resumeDelta ? { ...snapshot, messages: resumeDelta.messages,
            coverage: { ...snapshot.coverage, kind: "task_history_delta", baseRunId: resumeDelta.baseRunId },
        } : snapshot;`;
const replacement = anchor.replace("const continuation =", "const fullContinuation =") + `
        // Compact equivalent automated recovery evidence in the prompt only.
        // All comments, decisions and run receipts stay in the task history.
        const wakeMessageIds = new Set(normalized.comments.map((comment) => comment.id));
        wakeMessageIds.add(fullContinuation.objectiveSource?.id);
        const repeatedNotice = "Paperclip tried to continue this task again, but it still could not continue. Press Retry to start it again from the saved work.";
        const lastNotice = fullContinuation.messages.findLast((message) =>
            message.authorType === "system" && !message.deleted && message.body === repeatedNotice);
        const messages = fullContinuation.messages.filter((message) =>
            message.authorType !== "system" || message.deleted || message.body !== repeatedNotice
            || message === lastNotice || wakeMessageIds.has(message.id));
        const activeRecoveryRunIds = new Set([fullContinuation.interruptedRunId, fullContinuation.trigger?.sourceRunId]);
        const latestEquivalent = new Map();
        const outcomeKeys = new Map();
        for (const outcome of fullContinuation.recoveryOutcomes) {
            const { runId, recordedAt, ...decision } = outcome.decision ?? {};
            if (decision.actorId !== "fresh-continuation" || typeof runId !== "string" || !runId
                || typeof recordedAt !== "string" || activeRecoveryRunIds.has(runId)) continue;
            const key = JSON.stringify(decision).replaceAll(runId, "{run}");
            outcomeKeys.set(outcome, key);
            const previous = latestEquivalent.get(key);
            if (!previous || recordedAt >= previous.decision.recordedAt) latestEquivalent.set(key, outcome);
        }
        const recovery = fullContinuation.recoveryOutcomes.filter((outcome) =>
            !outcomeKeys.has(outcome) || latestEquivalent.get(outcomeKeys.get(outcome)) === outcome);
        const omitted = fullContinuation.messages.length - messages.length + fullContinuation.recoveryOutcomes.length - recovery.length;
        const continuation = omitted ? { ...fullContinuation, messages, recoveryOutcomes: recovery } : fullContinuation;
        if (omitted) lines.push("", \`Omitted \${omitted} duplicate automatic recovery records from this prompt. The complete records remain in the task history.\`);`;

export function installContinuationCompaction(serverRoot) {
  const resolve = createRequire(path.join(path.resolve(serverRoot), "package.json"));
  const filename = resolve.resolve.paths("@paperclipai/adapter-utils")
    ?.map((directory) => path.join(directory, "@paperclipai/adapter-utils/dist/server-utils.js"))
    .find((candidate) => existsSync(candidate));
  if (!filename) throw new Error("The pinned Paperclip prompt renderer is missing.");
  const source = readFileSync(filename, "utf8");
  const original = source.replace(replacement, anchor);
  const digest = createHash("sha256").update(original).digest("hex");
  if (digest !== originalDigest || original.split(anchor).length !== 2) {
    throw new Error("Continuation compaction requires the pinned Paperclip prompt renderer.");
  }
  const patched = original.replace(anchor, replacement);
  if (source !== patched) writeFileSync(filename, patched);
  console.log("Verified duplicate recovery compaction in the Paperclip prompt renderer.");
}
