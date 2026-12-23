import type { BadgeTone } from "@/components/ui/Badge";
import type { AssignmentPriority, AssignmentStatus, ReviewOutcome } from "@/lib/database.types";

export const ASSIGNMENT_STATUS_META: Record<
  AssignmentStatus,
  { label: string; tone: BadgeTone }
> = {
  pending: { label: "Pending", tone: "neutral" },
  in_progress: { label: "In Progress", tone: "brand" },
  recommended_for_clearance: { label: "Recommended for Clearance", tone: "success" },
  needs_clarification: { label: "Needs Clarification", tone: "warning" },
  requires_correction: { label: "Requires Correction", tone: "warning" },
  not_recommended: { label: "Not Recommended", tone: "danger" },
  completed: { label: "Completed", tone: "success" },
  removed: { label: "Removed", tone: "neutral" },
};

export const REVIEW_OUTCOMES: { value: ReviewOutcome; label: string; description: string }[] = [
  {
    value: "recommended_for_clearance",
    label: "Recommended for Clearance",
    description: "Departmental requirements appear satisfied; recommend clearance to BPLO.",
  },
  {
    value: "completed",
    label: "Completed",
    description: "Departmental review completed with observations recorded.",
  },
  {
    value: "needs_clarification",
    label: "Needs Clarification",
    description: "Requires clarification or supporting details before recommendation.",
  },
  {
    value: "requires_correction",
    label: "Requires Correction",
    description: "Deficiencies found; recommend returning to applicant for correction.",
  },
  {
    value: "not_recommended",
    label: "Not Recommended",
    description: "Department does not recommend clearance based on findings.",
  },
];

export const PRIORITY_META: Record<AssignmentPriority, { label: string; tone: BadgeTone }> = {
  low: { label: "Low", tone: "neutral" },
  normal: { label: "Normal", tone: "info" },
  high: { label: "High", tone: "warning" },
  urgent: { label: "Urgent", tone: "danger" },
};
