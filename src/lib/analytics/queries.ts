import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth/dal";
import type { DbApplicationStatus } from "@/lib/database.types";
import {
  computeChartSeries,
  computeDepartmentPerformance,
  computeProcessingPerformance,
  computeSummaryMetrics,
  type AnalyticsAppRow,
  type AnalyticsAssignmentRow,
  type AnalyticsDeptRow,
  type AnalyticsHistoryRow,
} from "./calculator";
import type { AnalyticsFilter } from "./schemas";

function previousPeriodBounds(filters: AnalyticsFilter): { prevFrom: string; prevTo: string } | null {
  if (filters.dateFrom && filters.dateTo) {
    const start = Date.parse(`${filters.dateFrom}T00:00:00Z`);
    const end = Date.parse(`${filters.dateTo}T00:00:00Z`);
    if (Number.isNaN(start) || Number.isNaN(end) || end < start) return null;
    const spanDays = Math.round((end - start) / (1000 * 60 * 60 * 24)) + 1;
    const prevEnd = new Date(start - 24 * 60 * 60 * 1000);
    const prevStart = new Date(prevEnd.getTime() - (spanDays - 1) * 24 * 60 * 60 * 1000);
    return {
      prevFrom: prevStart.toISOString().slice(0, 10),
      prevTo: prevEnd.toISOString().slice(0, 10),
    };
  }
  if (filters.year) {
    const prevYear = filters.year - 1;
    return { prevFrom: `${prevYear}-01-01`, prevTo: `${prevYear}-12-31` };
  }
  return null;
}

export async function getPhase9Analytics(filters: AnalyticsFilter) {
  const user = await requireUser();
  if (user.dbRole === "applicant") {
    redirect("/unauthorized");
  }

  const supabase = await createClient();
  const isSystemWide = user.dbRole === "administrator" || user.dbRole === "bplo_personnel";

  // Build effective date range in Asia/Manila (+08:00)
  const effectiveFrom = filters.dateFrom ?? (filters.year ? `${filters.year}-01-01` : undefined);
  const effectiveTo = filters.dateTo ?? (filters.year ? `${filters.year}-12-31` : undefined);

  let appsQuery = supabase
    .from("permit_applications")
    .select(
      "id, reference_number, application_status, business_name, permit_type_id, submitted_at, final_decision_at, created_at, permit_types(name)",
    )
    .neq("application_status", "draft")
    .order("submitted_at", { ascending: false })
    .limit(2000);

  if (filters.permitTypeId) appsQuery = appsQuery.eq("permit_type_id", filters.permitTypeId);
  if (filters.status) appsQuery = appsQuery.eq("application_status", filters.status);
  if (effectiveFrom) appsQuery = appsQuery.gte("submitted_at", `${effectiveFrom}T00:00:00+08:00`);
  if (effectiveTo) appsQuery = appsQuery.lte("submitted_at", `${effectiveTo}T23:59:59+08:00`);

  let deptsQuery = supabase
    .from("departments")
    .select("id, department_name, department_code, is_external_agency, is_active")
    .order("department_name");

  if (!isSystemWide && user.departments.length > 0) {
    deptsQuery = deptsQuery.in(
      "id",
      user.departments.map((d) => d.id),
    );
  }

  const [appsRes, typesRes, deptsRes, assignRes, overviewCountsRes] = await Promise.all([
    appsQuery,
    supabase.from("permit_types").select("id, name").order("sort_order").order("name"),
    deptsQuery,
    supabase
      .from("application_department_assignments")
      .select("id, application_id, department_id, assignment_status, assigned_at, completed_at, target_date")
      .neq("assignment_status", "removed")
      .limit(4000),
    isSystemWide ? supabase.rpc("get_analytics_overview_counts") : Promise.resolve({ data: null }),
  ]);

  if (appsRes.error) throw new Error("Could not load analytics data.");

  const rawApps: AnalyticsAppRow[] = (appsRes.data ?? []).map((a) => ({
    id: a.id,
    reference_number: a.reference_number,
    application_status: a.application_status as DbApplicationStatus,
    business_name: a.business_name,
    permit_type_id: a.permit_type_id,
    permit_type_name: a.permit_types?.name ?? "Unknown",
    submitted_at: a.submitted_at,
    final_decision_at: a.final_decision_at,
    created_at: a.created_at,
  }));

  const allAssignments = (assignRes.data ?? []) as AnalyticsAssignmentRow[];

  // Filter applications by departmentId if selected (without duplicating rows!)
  const apps = filters.departmentId
    ? rawApps.filter((app) =>
        allAssignments.some((a) => a.application_id === app.id && a.department_id === filters.departmentId),
      )
    : rawApps;

  const appIds = new Set(apps.map((a) => a.id));
  const scopedAssignments = allAssignments.filter(
    (a) => appIds.has(a.application_id) && (!filters.departmentId || a.department_id === filters.departmentId),
  );

  // Fetch status history only for matched applications (chunked if needed, up to 500)
  const historyIds = apps.slice(0, 500).map((a) => a.id);
  const historyRes =
    historyIds.length > 0
      ? await supabase
          .from("application_status_history")
          .select("application_id, previous_status, new_status, created_at")
          .in("application_id", historyIds)
      : { data: [] };

  // Previous period comparison only when valid bounds exist
  let prevApps: AnalyticsAppRow[] | null = null;
  const prevBounds = previousPeriodBounds(filters);
  if (prevBounds) {
    let prevQ = supabase
      .from("permit_applications")
      .select("id, reference_number, application_status, business_name, permit_type_id, submitted_at, final_decision_at, created_at")
      .neq("application_status", "draft")
      .gte("submitted_at", `${prevBounds.prevFrom}T00:00:00+08:00`)
      .lte("submitted_at", `${prevBounds.prevTo}T23:59:59+08:00`)
      .limit(2000);
    if (filters.permitTypeId) prevQ = prevQ.eq("permit_type_id", filters.permitTypeId);
    const prevRes = await prevQ;
    prevApps = (prevRes.data ?? []).map((a) => ({
      ...a,
      application_status: a.application_status as DbApplicationStatus,
      permit_type_name: "",
    }));
  }

  const countsRow = Array.isArray(overviewCountsRes.data) ? overviewCountsRes.data[0] : null;
  const hasNarrowingFilter = Boolean(effectiveFrom || effectiveTo || filters.permitTypeId || filters.status || filters.departmentId);

  const summary = computeSummaryMetrics({
    apps,
    totalApplicationsIncludingDrafts: !hasNarrowingFilter && countsRow ? Number(countsRow.total_applications) : apps.length,
    registeredBusinesses: countsRow ? Number(countsRow.total_businesses) : null,
    registeredApplicants: countsRow ? Number(countsRow.total_applicants) : null,
    previousPeriodApps: prevApps,
  });

  const charts = computeChartSeries(apps);
  const departments = (deptsRes.data ?? []) as AnalyticsDeptRow[];
  const deptPerformance = computeDepartmentPerformance(
    filters.departmentId ? departments.filter((d) => d.id === filters.departmentId) : departments,
    scopedAssignments,
  );
  const processing = computeProcessingPerformance(
    apps,
    (historyRes.data ?? []) as AnalyticsHistoryRow[],
    scopedAssignments,
  );

  return {
    role: user.dbRole,
    isSystemWide,
    apps,
    permitTypes: typesRes.data ?? [],
    departments,
    summary,
    charts,
    deptPerformance,
    processing,
  };
}
