/** Application status labels for Phases 3 to 7. Safe to import from client components. */
import type { BadgeTone } from "@/components/ui/Badge";
import type { DbApplicationStatus } from "@/lib/database.types";

export const APPLICATION_STATUS_LABELS: Record<DbApplicationStatus, string> = {
  draft: "Draft",
  submitted: "Submitted",
  initial_bplo_review: "Initial BPLO Review",
  for_departmental_review: "For Departmental Review",
  department_review_in_progress: "Department Review In Progress",
  pending_department_clarification: "Pending Department Clarification",
  pending_applicant_action: "Pending Applicant Action",
  departmental_review_completed: "Departmental Review Completed",
  for_final_bplo_review: "For Final BPLO Review",
  returned_for_correction: "Returned for Correction",
  approved: "Approved",
  rejected: "Rejected",
  cancelled: "Cancelled",
};
export const APPLICATION_STATUSES = Object.keys(APPLICATION_STATUS_LABELS) as DbApplicationStatus[];

export const APPLICATION_STATUS_TONES: Record<DbApplicationStatus, BadgeTone> = {
  draft: "neutral",
  submitted: "info",
  initial_bplo_review: "brand",
  for_departmental_review: "brand",
  department_review_in_progress: "brand",
  pending_department_clarification: "warning",
  pending_applicant_action: "warning",
  departmental_review_completed: "info",
  for_final_bplo_review: "brand",
  returned_for_correction: "warning",
  approved: "success",
  rejected: "danger",
  cancelled: "danger",
};

export const APPLICATIONS_PAGE_SIZE = 15;
