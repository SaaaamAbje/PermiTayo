import "server-only";
import { createClient } from "@/lib/supabase/server";
import { requireRole, requireUser } from "@/lib/auth/dal";
import { isUuid } from "@/lib/business/queries";
import type { NotificationFilter } from "./constants";

export async function getUnreadNotificationCount(): Promise<number> {
  const user = await requireUser();
  const supabase = await createClient();
  const { count } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("recipient_user_id", user.id)
    .eq("is_read", false);

  return count ?? 0;
}

export async function listMyNotifications(filter: NotificationFilter = "all", limit = 40) {
  const user = await requireUser();
  const supabase = await createClient();

  let query = supabase
    .from("notifications")
    .select(
      "id, application_id, notification_type, category, title, message, action_url, is_read, created_at, read_at, permit_applications(reference_number)",
    )
    .eq("recipient_user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (filter === "unread") query = query.eq("is_read", false);
  else if (filter === "read") query = query.eq("is_read", true);
  else if (
    filter === "application_updates" ||
    filter === "review_assignments" ||
    filter === "action_required"
  ) {
    query = query.eq("category", filter);
  }

  const { data, error } = await query;
  if (error) throw new Error("Could not load notifications.");
  return data ?? [];
}

export async function getMyNotificationPreferences() {
  const user = await requireUser();
  const supabase = await createClient();

  const { data } = await supabase
    .from("notification_preferences")
    .select(
      "application_status_updates, document_verification_updates, review_assignments, correction_requests, deadline_reminders, updated_at",
    )
    .eq("user_id", user.id)
    .maybeSingle();

  return (
    data ?? {
      application_status_updates: true,
      document_verification_updates: true,
      review_assignments: true,
      correction_requests: true,
      deadline_reminders: true,
      updated_at: null,
    }
  );
}

export async function listApplicantTrackingApplications() {
  const user = await requireRole("applicant");
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("permit_applications")
    .select(
      "id, reference_number, application_status, business_name, submitted_at, updated_at, permit_types(name), business_establishments(registered_business_name), application_department_assignments(id, assignment_status, is_required)",
    )
    .eq("applicant_id", user.id)
    .neq("application_status", "draft")
    .order("updated_at", { ascending: false });

  if (error) throw new Error("Could not load your tracked applications.");
  return data ?? [];
}

export async function getApplicantTrackingDetail(applicationId: string) {
  const user = await requireRole("applicant");
  if (!isUuid(applicationId)) return null;
  const supabase = await createClient();

  const { data: app, error } = await supabase
    .from("permit_applications")
    .select(
      "id, reference_number, application_status, business_name, business_address, permit_type_id, submitted_at, cancelled_at, cancellation_reason, final_decision_at, final_decision_remarks, updated_at, permit_types(name, application_code), business_establishments(registered_business_name, business_reference_number)",
    )
    .eq("id", applicationId)
    .eq("applicant_id", user.id)
    .maybeSingle();

  if (error || !app) return null;

  const [historyRes, assignmentsRes, reqsRes, docsRes] = await Promise.all([
    supabase
      .from("application_status_history")
      .select("id, previous_status, new_status, remarks, changed_by, created_at")
      .eq("application_id", applicationId)
      .order("created_at", { ascending: true }),
    // Applicants only see department name & high-level status, NEVER departmental_reviews/internal_remarks.
    supabase
      .from("application_department_assignments")
      .select("id, assignment_status, is_required, review_sequence, completed_at, departments(department_name, department_code)")
      .eq("application_id", applicationId)
      .neq("assignment_status", "removed")
      .order("review_sequence"),
    supabase
      .from("permit_requirements")
      .select("id, name, is_required")
      .eq("permit_type_id", app.permit_type_id)
      .eq("is_active", true)
      .order("display_order"),
    supabase
      .from("application_documents")
      .select("id, requirement_id, document_status, review_comment, is_current, uploaded_at")
      .eq("application_id", applicationId)
      .eq("is_current", true),
  ]);

  const docByReq = new Map((docsRes.data ?? []).map((d) => [d.requirement_id, d]));
  const requirements = (reqsRes.data ?? []).map((r) => {
    const doc = docByReq.get(r.id);
    return {
      id: r.id,
      name: r.name,
      isRequired: r.is_required,
      uploaded: Boolean(doc),
      status: doc?.document_status ?? "not_uploaded",
      applicantComment: doc?.review_comment ?? null,
    };
  });

  return {
    application: app,
    applicantId: user.id,
    history: historyRes.data ?? [],
    assignments: assignmentsRes.data ?? [],
    requirements,
  };
}
