import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireRole, requireUser } from "@/lib/auth/dal";
import { isUuid } from "@/lib/business/queries";
import type { AssignmentPriority, AssignmentStatus, DbApplicationStatus } from "@/lib/database.types";
import { evaluateRoutingRules } from "./evaluator";

export async function listRoutingRules() {
  const user = await requireUser();
  if (user.dbRole !== "administrator" && user.dbRole !== "bplo_personnel") {
    redirect("/unauthorized");
  }
  const supabase = await createClient();
  const [rulesRes, typesRes, deptsRes] = await Promise.all([
    supabase
      .from("routing_rules")
      .select(
        "*, permit_types(name, application_code), departments(department_name, department_code, is_active, is_external_agency)",
      )
      .order("review_sequence")
      .order("rule_name"),
    supabase.from("permit_types").select("id, name, application_code, is_active").order("sort_order").order("name"),
    supabase
      .from("departments")
      .select("id, department_name, department_code, is_active, is_external_agency")
      .order("department_name"),
  ]);

  if (rulesRes.error) throw new Error("Could not load routing rules.");
  return {
    rules: rulesRes.data ?? [],
    permitTypes: typesRes.data ?? [],
    departments: deptsRes.data ?? [],
  };
}

export async function listBploRoutingQueue(filters: { q?: string; status?: string } = {}) {
  await requireRole("bplo");
  const supabase = await createClient();

  let query = supabase
    .from("permit_applications")
    .select(
      "id, reference_number, application_status, business_name, business_category, submitted_at, updated_at, permit_types(name), application_department_assignments(id, assignment_status, is_required, departments(department_code))",
    )
    .neq("application_status", "draft")
    .order("submitted_at", { ascending: false })
    .limit(50);

  if (filters.status) query = query.eq("application_status", filters.status as DbApplicationStatus);
  if (filters.q) query = query.or(`reference_number.ilike.%${filters.q}%,business_name.ilike.%${filters.q}%`);

  const { data, error } = await query;
  if (error) throw new Error("Could not load BPLO application queue.");
  return data ?? [];
}

export async function getBploOverviewStats() {
  await requireRole("bplo");
  const supabase = await createClient();
  const [submitted, inDept, completedDept, recent] = await Promise.all([
    supabase
      .from("permit_applications")
      .select("id", { count: "exact", head: true })
      .in("application_status", ["submitted", "initial_bplo_review"]),
    supabase
      .from("permit_applications")
      .select("id", { count: "exact", head: true })
      .in("application_status", ["for_departmental_review", "department_review_in_progress", "pending_department_clarification"]),
    supabase
      .from("permit_applications")
      .select("id", { count: "exact", head: true })
      .in("application_status", ["departmental_review_completed", "for_final_bplo_review"]),
    supabase
      .from("permit_applications")
      .select("id, reference_number, application_status, business_name, submitted_at, permit_types(name)")
      .neq("application_status", "draft")
      .order("submitted_at", { ascending: false })
      .limit(8),
  ]);

  return {
    awaitingIntake: submitted.count ?? 0,
    inDepartmentalReview: inDept.count ?? 0,
    readyForFinalReview: completedDept.count ?? 0,
    recent: recent.data ?? [],
  };
}

export async function getBploApplicationRoutingData(applicationId: string) {
  await requireRole("bplo");
  if (!isUuid(applicationId)) return null;
  const supabase = await createClient();

  const { data: app, error } = await supabase
    .from("permit_applications")
    .select(
      "*, permit_types(id, name, application_code), business_establishments(id, registered_business_name, trade_name, ownership_type, employee_count, business_category, barangay, municipality, owner_full_name)",
    )
    .eq("id", applicationId)
    .neq("application_status", "draft")
    .maybeSingle();

  if (error || !app) return null;

  const [assignmentsRes, rulesRes, deptsRes, membersRes, docsRes, historyRes, routingHistRes] = await Promise.all([
    supabase
      .from("application_department_assignments")
      .select(
        "*, departments(id, department_name, department_code, is_external_agency), assignee:profiles!application_department_assignments_assigned_to_fkey(full_name), departmental_reviews(*, reviewer:profiles!departmental_reviews_reviewed_by_fkey(full_name))",
      )
      .eq("application_id", applicationId)
      .neq("assignment_status", "removed")
      .order("review_sequence")
      .order("created_at"),
    supabase
      .from("routing_rules")
      .select("*, departments(department_name, department_code)")
      .eq("is_active", true)
      .order("review_sequence"),
    supabase
      .from("departments")
      .select("id, department_name, department_code, is_external_agency")
      .eq("is_active", true)
      .order("department_name"),
    supabase
      .from("department_members")
      .select("department_id, profile_id, department_position, profiles(id, full_name, role)")
      .order("created_at"),
    supabase
      .from("application_documents")
      .select("id, requirement_id, original_filename, document_status, permit_requirements(name, is_required), document_verification_results(overall_result, processing_status)")
      .eq("application_id", applicationId)
      .eq("is_current", true),
    supabase
      .from("application_status_history")
      .select("id, previous_status, new_status, remarks, created_at, actor:profiles(full_name)")
      .eq("application_id", applicationId)
      .order("created_at", { ascending: false }),
    supabase
      .from("routing_history")
      .select("id, action, remarks, created_at, actor:profiles(full_name)")
      .eq("application_id", applicationId)
      .order("created_at", { ascending: false }),
  ]);

  const suggestedRules = evaluateRoutingRules(rulesRes.data ?? [], {
    permitTypeId: app.permit_type_id,
    businessCategory: app.business_category ?? app.business_establishments?.business_category ?? null,
    ownershipType: app.business_establishments?.ownership_type ?? null,
    employeeCount: app.business_establishments?.employee_count ?? null,
  });

  return {
    application: app,
    assignments: assignmentsRes.data ?? [],
    suggestedRules,
    activeDepartments: deptsRes.data ?? [],
    departmentMembers: membersRes.data ?? [],
    documents: docsRes.data ?? [],
    statusHistory: historyRes.data ?? [],
    routingHistory: routingHistRes.data ?? [],
  };
}

export async function listDepartmentAssignments(filters: {
  q?: string;
  status?: string;
  priority?: string;
} = {}) {
  const user = await requireUser();
  if (user.dbRole !== "department_personnel" && user.dbRole !== "department_head") {
    redirect("/unauthorized");
  }
  const supabase = await createClient();

  let query = supabase
    .from("application_department_assignments")
    .select(
      "*, departments(department_name, department_code, is_external_agency), assignee:profiles!application_department_assignments_assigned_to_fkey(full_name), permit_applications(id, reference_number, business_name, application_status, submitted_at, permit_types(name))",
    )
    .neq("assignment_status", "removed")
    .order("created_at", { ascending: false });

  if (filters.status) query = query.eq("assignment_status", filters.status as AssignmentStatus);
  if (filters.priority) query = query.eq("priority", filters.priority as AssignmentPriority);

  const { data, error } = await query;
  if (error) throw new Error("Could not load department assignments.");

  let rows = data ?? [];
  if (filters.q) {
    const q = filters.q.toLowerCase();
    rows = rows.filter(
      (r) =>
        r.permit_applications?.reference_number?.toLowerCase().includes(q) ||
        r.permit_applications?.business_name?.toLowerCase().includes(q),
    );
  }
  return rows;
}

export async function getDepartmentAssignmentDetail(applicationId: string) {
  const user = await requireUser();
  if (user.dbRole !== "department_personnel" && user.dbRole !== "department_head") {
    redirect("/unauthorized");
  }
  if (!isUuid(applicationId)) return null;
  const supabase = await createClient();

  const [appRes, assignmentsRes, docsRes, membersRes] = await Promise.all([
    supabase
      .from("permit_applications")
      .select(
        "id, reference_number, application_status, business_name, business_address, nature_of_business, business_category, applicant_remarks, submitted_at, permit_types(name, application_code), business_establishments(registered_business_name, trade_name, business_type, ownership_type, barangay, municipality, employee_count)",
      )
      .eq("id", applicationId)
      .maybeSingle(),
    supabase
      .from("application_department_assignments")
      .select(
        "*, departments(id, department_name, department_code), assignee:profiles!application_department_assignments_assigned_to_fkey(full_name), departmental_reviews(*, reviewer:profiles!departmental_reviews_reviewed_by_fkey(full_name))",
      )
      .eq("application_id", applicationId)
      .neq("assignment_status", "removed")
      .order("created_at"),
    supabase
      .from("application_documents")
      .select(
        "id, original_filename, document_status, uploaded_at, permit_requirements(name, is_required), document_verification_results(overall_result, summary, processing_status)",
      )
      .eq("application_id", applicationId)
      .eq("is_current", true),
    supabase
      .from("department_members")
      .select("department_id, profile_id, profiles(id, full_name, role)"),
  ]);

  if (appRes.error || !appRes.data) return null;
  return {
    application: appRes.data,
    assignments: assignmentsRes.data ?? [],
    documents: docsRes.data ?? [],
    departmentMembers: membersRes.data ?? [],
  };
}

export async function getDepartmentHeadDashboardData() {
  await requireRole("department-head");
  const supabase = await createClient();

  const [assignmentsRes, membersRes] = await Promise.all([
    supabase
      .from("application_department_assignments")
      .select(
        "*, departments(id, department_name, department_code), assignee:profiles!application_department_assignments_assigned_to_fkey(full_name), permit_applications(id, reference_number, business_name, application_status, permit_types(name)), departmental_reviews(id, review_outcome, findings, submitted_at, reviewer:profiles!departmental_reviews_reviewed_by_fkey(full_name))",
      )
      .neq("assignment_status", "removed")
      .order("created_at", { ascending: false }),
    supabase
      .from("department_members")
      .select("department_id, profile_id, department_position, profiles(id, full_name, role)"),
  ]);

  if (assignmentsRes.error) throw new Error("Could not load department head dashboard.");
  const rows = assignmentsRes.data ?? [];
  const today = new Date().toISOString().slice(0, 10);

  return {
    assignments: rows,
    members: membersRes.data ?? [],
    stats: {
      total: rows.length,
      pending: rows.filter((r) => ["pending", "in_progress"].includes(r.assignment_status)).length,
      overdue: rows.filter(
        (r) =>
          r.target_date &&
          r.target_date < today &&
          ["pending", "in_progress", "needs_clarification", "requires_correction"].includes(r.assignment_status),
      ).length,
      completed: rows.filter((r) =>
        ["recommended_for_clearance", "completed", "not_recommended"].includes(r.assignment_status),
      ).length,
    },
  };
}
