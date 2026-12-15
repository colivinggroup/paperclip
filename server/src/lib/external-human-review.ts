export const externalHumanReview = "external_human_review_v1";

export function requiresInteractiveDecision(payload: Record<string, unknown> | undefined) {
  return payload?.decisionPolicy === externalHumanReview;
}
