"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import {
  assignDepartmentSchema,
  bploDecisionSchema,
  departmentUpsertSchema,
  routingRuleUpsertSchema,
  submitReviewSchema,
} from "./schemas";

type ActionResult = { ok: true; message?: string } | { ok: false; error: string };

function refreshRouting(applicationId?: string) {
  revalidatePath("/dashboard/admin/departments");
  revalidatePath("/dashboard/admin/routing-rules");
  revalidatePath("/dashboard/bplo");
  revalidatePath("/dashboard/bplo/queue");
  revalidatePath("/dashboard/bplo/routing");
  revalidatePath("/dashboard/department");
  revalidatePath("/dashboard/department/reviews");
  revalidatePath("/dashboard/department-head");
  revalidatePath("/dashboard/department-head/approvals");
  if (applicationId) {
    revalidatePath(`/dashboard/bplo/applications/${applicationId}/routing`);
    revalidatePath(`/dashboard/bplo/applications/${applicationId}/final-review`);
    revalidatePath(`/dashboard/department/applications/${applicationId}`);
    revalidatePath(`/dashboard/applicant/applications/${applicationId}`);
  }
}

export async function upsertDepartmentAction(formData: FormData): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user || user.status !== "active" || user.dbRole !== "administrator") {
    return { ok: false, error: "Only administrators can manage departments." };
  }

  const rawId = formData.get("id");
  const parsed = departmentUpsertSchema.safeParse({
    id: typeof rawId === "string" && rawId ? rawId : undefined,
    name: formData.get("name"),
    code: formData.get("code"),
    description: formData.get("description") ?? "",
    contactInfo: formData.get("contactInfo") ?? "",
    isExternalAgency: formData.get("isExternalAgency") === "true",
  });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid department details." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_upsert_department", {
    p_id: parsed.data.id ?? null,
    p_name: parsed.data.name,
    p_code: parsed.data.code,
    p_description: parsed.data.description,
    p_contact_info: parsed.data.contactInfo,
    p_is_external_agency: parsed.data.isExternalAgency,
  });

  if (error) return { ok: false, error: error.message || "Could not save department." };
  refreshRouting();
  return { ok: true, message: parsed.data.id ? "Department updated." : "Department created." };
}

export async function upsertRoutingRuleAction(formData: FormData): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user || user.status !== "active" || user.dbRole !== "administrator") {
    return { ok: false, error: "Only administrators can configure routing rules." };
  }

  const rawId = formData.get("id");
  const minEmpRaw = formData.get("minEmployees");
  const ownershipRaw = formData.getAll("ownershipTypes").map(String).filter(Boolean);

  const parsed = routingRuleUpsertSchema.safeParse({
    id: typeof rawId === "string" && rawId ? rawId : undefined,
    ruleName: formData.get("ruleName"),
    description: formData.get("description") ?? "",
    permitTypeId: formData.get("permitTypeId"),
    businessCategory: formData.get("businessCategory") ?? "",
    departmentId: formData.get("departmentId"),
    minEmployees: typeof minEmpRaw === "string" && minEmpRaw ? minEmpRaw : undefined,
    ownershipTypes: ownershipRaw,
    isRequired: formData.get("isRequired") !== "false",
    reviewSequence: formData.get("reviewSequence") || 1,
    reviewGroup: formData.get("reviewGroup") || "default",
    isActive: formData.get("isActive") !== "false",
  });

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid routing rule." };
  }

  const conditions: Record<string, unknown> = {};
  if (typeof parsed.data.minEmployees === "number" && parsed.data.minEmployees > 0) {
    conditions.min_employees = parsed.data.minEmployees;
  }
  if (parsed.data.ownershipTypes.length > 0) {
    conditions.ownership_types = parsed.data.ownershipTypes;
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_upsert_routing_rule", {
    p_id: parsed.data.id ?? null,
    p_rule_name: parsed.data.ruleName,
    p_description: parsed.data.description,
    p_permit_type_id: parsed.data.permitTypeId,
    p_business_category: parsed.data.businessCategory || null,
    p_department_id: parsed.data.departmentId,
    p_conditions: conditions,
    p_is_required: parsed.data.isRequired,
    p_review_sequence: parsed.data.reviewSequence,
    p_review_group: parsed.data.reviewGroup,
    p_is_active: parsed.data.isActive,
  });

  if (error) return { ok: false, error: error.message || "Could not save routing rule." };
  refreshRouting();
  return { ok: true, message: parsed.data.id ? "Routing rule updated." : "Routing rule created." };
}

export async function assignDepartmentManualAction(input: {
  applicationId: string;
  departmentId: string;
  assignedTo?: string;
  routingRuleId?: string;
  reviewSequence?: number;
  reviewGroup?: string;
  isRequired?: boolean;
  priority?: "low" | "normal" | "high" | "urgent";
  targetDate?: string;
}): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user || user.status !== "active" || user.dbRole !== "bplo_personnel") {
    return { ok: false, error: "Only BPLO personnel can assign departments." };
  }

  const parsed = assignDepartmentSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid assignment request." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("bplo_assign_department", {
    p_application_id: parsed.data.applicationId,
    p_department_id: parsed.data.departmentId,
    p_assigned_to: parsed.data.assignedTo || null,
    p_routing_rule_id: parsed.data.routingRuleId || null,
    p_review_sequence: parsed.data.reviewSequence,
    p_review_group: parsed.data.reviewGroup,
    p_is_required: parsed.data.isRequired,
    p_priority: parsed.data.priority,
    p_target_date: parsed.data.targetDate || null,
  });

  if (error) return { ok: false, error: error.message || "Could not assign department." };
  refreshRouting(parsed.data.applicationId);
  return { ok: true, message: "Department assigned." };
}

export async function removeAssignmentAction(assignmentId: string, applicationId: string, remarks?: string): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user || user.status !== "active" || user.dbRole !== "bplo_personnel") {
    return { ok: false, error: "Only BPLO personnel can remove assignments." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("bplo_remove_assignment", {
    p_assignment_id: assignmentId,
    p_remarks: remarks || null,
  });

  if (error) return { ok: false, error: error.message || "Could not remove assignment." };
  refreshRouting(applicationId);
  return { ok: true, message: "Assignment removed." };
}

export async function reassignReviewerAction(
  assignmentId: string,
  reviewerId: string | null,
  applicationId?: string,
): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user || user.status !== "active" || !["bplo_personnel", "department_head"].includes(user.dbRole)) {
    return { ok: false, error: "Unauthorized." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("reassign_department_reviewer", {
    p_assignment_id: assignmentId,
    p_reviewer_id: reviewerId,
  });

  if (error) return { ok: false, error: error.message || "Could not reassign reviewer." };
  refreshRouting(applicationId);
  return { ok: true, message: "Reviewer updated." };
}

export async function startDepartmentReviewAction(assignmentId: string, applicationId: string): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user || user.status !== "active" || !["department_personnel", "department_head"].includes(user.dbRole)) {
    return { ok: false, error: "Only department personnel can start a review." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("department_start_review", { p_assignment_id: assignmentId });
  if (error) return { ok: false, error: error.message || "Could not start review." };
  refreshRouting(applicationId);
  return { ok: true, message: "Review started." };
}

export async function submitDepartmentReviewAction(
  input: {
    assignmentId: string;
    applicationId: string;
    outcome: string;
    findings: string;
    recommendations?: string;
    internalRemarks?: string;
  },
): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user || user.status !== "active" || !["department_personnel", "department_head"].includes(user.dbRole)) {
    return { ok: false, error: "Only department personnel can submit a review." };
  }

  const parsed = submitReviewSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid review fields." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("department_submit_review", {
    p_assignment_id: parsed.data.assignmentId,
    p_outcome: parsed.data.outcome,
    p_findings: parsed.data.findings,
    p_recommendations: parsed.data.recommendations || null,
    p_internal_remarks: parsed.data.internalRemarks || null,
  });

  if (error) return { ok: false, error: error.message || "Could not submit review." };
  refreshRouting(input.applicationId);
  return { ok: true, message: "Departmental review submitted." };
}

export async function returnDepartmentReviewAction(
  assignmentId: string,
  remarks: string,
  applicationId?: string,
): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user || user.status !== "active" || user.dbRole !== "department_head") {
    return { ok: false, error: "Only department heads can return departmental reviews." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("head_return_departmental_review", {
    p_assignment_id: assignmentId,
    p_remarks: remarks,
  });

  if (error) return { ok: false, error: error.message || "Could not return review." };
  refreshRouting(applicationId);
  return { ok: true, message: "Review returned to assigned personnel." };
}

export async function bploSetApplicationStatusAction(input: {
  applicationId: string;
  status: string;
  remarks?: string;
}): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user || user.status !== "active" || user.dbRole !== "bplo_personnel") {
    return { ok: false, error: "Only BPLO personnel can record final review decisions." };
  }

  const parsed = bploDecisionSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid status update." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("bplo_set_application_status", {
    p_application_id: parsed.data.applicationId,
    p_status: parsed.data.status,
    p_remarks: parsed.data.remarks || null,
  });

  if (error) return { ok: false, error: error.message || "Could not update application status." };
  refreshRouting(parsed.data.applicationId);
  return { ok: true, message: "Application status updated." };
}
