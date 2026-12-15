import { notifyToolReviewChange } from "../services/tool-review-work-notifications.js";
import { writeApprovalChange } from "../services/approval-work-notifications.js";
import { and, eq, inArray } from "drizzle-orm";
import { activityLog, approvals, type Db } from "@paperclipai/db";
import { notFound, unprocessable } from "../errors.js";
import { requiresInteractiveDecision } from "./external-human-review.js";

export const resolvableApprovalStatuses = ["pending", "revision_requested"];

export function approvalResolutionRecords(db: Db) {
  const canResolveStatuses = new Set(resolvableApprovalStatuses);
  const resolvableStatuses = resolvableApprovalStatuses;
  type ApprovalRecord = typeof approvals.$inferSelect;
  type ResolutionResult = { approval: ApprovalRecord; applied: boolean };
  async function getExistingApproval(id: string, database: Db = db) {
    const existing = await database
      .select()
      .from(approvals)
      .where(eq(approvals.id, id))
      .then((rows) => rows[0] ?? null);
    if (!existing) throw notFound("Approval not found");
    return existing;
  }

  async function resolveApproval(
    id: string,
    targetStatus: "approved" | "rejected",
    decidedByUserId: string,
    decisionNote: string | null | undefined,
    database: Db = db,
    interactive = false,
  ): Promise<ResolutionResult> {
    const existing = await getExistingApproval(id, database);
    const external = targetStatus === "approved" && requiresInteractiveDecision(existing.payload);
    if (external && (!interactive || existing.payload.reviewerUserId !== decidedByUserId)) {
      throw unprocessable("Only the named reviewer can approve an external review from a signed-in session.");
    }
    if (!canResolveStatuses.has(existing.status)) {
      if (existing.status === targetStatus) {
        return { approval: existing, applied: false };
      }
      throw unprocessable(
        `Only pending or revision requested approvals can be ${targetStatus === "approved" ? "approved" : "rejected"}`,
      );
    }

    const now = new Date();
    const updated = await writeApprovalChange(database, existing.companyId, async tx => {
      await notifyToolReviewChange(tx, existing.companyId);
      const [record] = await tx.update(approvals).set({
        status: targetStatus,
        decidedByUserId,
        decisionNote: decisionNote ?? null,
        decidedAt: now,
        updatedAt: now,
      }).where(and(eq(approvals.id, id), inArray(approvals.status, resolvableStatuses))).returning();
      if (record && external) {
        await tx.insert(activityLog).values({
          companyId: record.companyId,
          actorType: "user",
          actorId: decidedByUserId,
          action: "approval.external_human_approved",
          entityType: "approval",
          entityId: record.id,
        });
      }
      return record ?? null;
    }, { approvalId: id });

    if (updated) {
      return { approval: updated, applied: true };
    }

    const latest = await getExistingApproval(id, database);
    if (latest.status === targetStatus) {
      return { approval: latest, applied: false };
    }

    throw unprocessable(
      `Only pending or revision requested approvals can be ${targetStatus === "approved" ? "approved" : "rejected"}`,
    );
  }

  return { getExistingApproval, resolveApproval };
}
