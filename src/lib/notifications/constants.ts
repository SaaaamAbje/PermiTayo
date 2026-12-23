import type { DbApplicationStatus } from "@/lib/database.types";

export const NOTIFICATION_FILTERS = [
  { value: "all", label: "All" },
  { value: "unread", label: "Unread" },
  { value: "read", label: "Read" },
  { value: "application_updates", label: "Application Updates" },
  { value: "review_assignments", label: "Review Assignments" },
  { value: "action_required", label: "Action Required" },
] as const;

export type NotificationFilter = (typeof NOTIFICATION_FILTERS)[number]["value"];

export function isSafeNotificationUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  return url.startsWith("/dashboard/") && !url.includes("://") && !url.startsWith("//");
}

export interface ProgressStage {
  key: string;
  label: string;
  state: "completed" | "current" | "upcoming" | "attention";
}

/**
 * Computes actual workflow stages from real application status & departmental progress.
 * Never uses arbitrary percentages.
 */
export function computeApplicationStages(status: DbApplicationStatus): ProgressStage[] {
  const isTerminal = status === "approved" || status === "rejected" || status === "cancelled";

  const submittedDone = status !== "draft";
  const bploIntakeDone = [
    "for_departmental_review",
    "department_review_in_progress",
    "pending_department_clarification",
    "departmental_review_completed",
    "for_final_bplo_review",
    "approved",
    "rejected",
  ].includes(status);

  const deptReviewDone = [
    "departmental_review_completed",
    "for_final_bplo_review",
    "approved",
    "rejected",
  ].includes(status);

  const deptReviewActive = [
    "for_departmental_review",
    "department_review_in_progress",
    "pending_department_clarification",
  ].includes(status);

  const finalDone = status === "approved" || status === "rejected";
  const needsAction = status === "pending_applicant_action" || status === "returned_for_correction";

  return [
    {
      key: "submitted",
      label: "Application Submitted",
      state: submittedDone ? "completed" : "current",
    },
    {
      key: "bplo_intake",
      label: "Initial BPLO Review",
      state: bploIntakeDone
        ? "completed"
        : needsAction
          ? "attention"
          : status === "submitted" || status === "initial_bplo_review"
            ? "current"
            : "upcoming",
    },
    {
      key: "departmental_review",
      label: "Departmental Review",
      state: deptReviewDone
        ? "completed"
        : deptReviewActive
          ? status === "pending_department_clarification"
            ? "attention"
            : "current"
          : "upcoming",
    },
    {
      key: "final_bplo_review",
      label: "Final BPLO Assessment",
      state: finalDone
        ? "completed"
        : status === "departmental_review_completed" || status === "for_final_bplo_review"
          ? "current"
          : "upcoming",
    },
    {
      key: "decision",
      label:
        status === "approved"
          ? "Approved"
          : status === "rejected"
            ? "Rejected"
            : status === "cancelled"
              ? "Cancelled"
              : "Final Decision",
      state: isTerminal ? "completed" : "upcoming",
    },
  ];
}
