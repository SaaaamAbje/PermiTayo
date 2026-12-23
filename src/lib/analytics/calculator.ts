import { APPLICATION_STATUS_LABELS } from "@/lib/applications/constants";
import type { DbApplicationStatus } from "@/lib/database.types";
import type { AnalyticsFilter, ReportType } from "./schemas";

export interface AnalyticsAppRow {
  id: string;
  reference_number: string | null;
  application_status: DbApplicationStatus;
  business_name: string | null;
  permit_type_id: string;
  permit_type_name: string;
  submitted_at: string | null;
  final_decision_at: string | null;
  created_at: string;
}

export interface AnalyticsDeptRow {
  id: string;
  department_name: string;
  department_code: string;
  is_external_agency: boolean;
  is_active: boolean;
}

export interface AnalyticsAssignmentRow {
  id: string;
  application_id: string;
  department_id: string;
  assignment_status: string;
  assigned_at: string;
  completed_at: string | null;
  target_date: string | null;
}

export interface AnalyticsHistoryRow {
  application_id: string;
  previous_status: string | null;
  new_status: string;
  created_at: string;
}

const MS_PER_DAY = 1000 * 60 * 60 * 24;

function manilaDateKey(iso: string): string {
  // Asia/Manila is UTC+8 year-round (no DST)
  const d = new Date(new Date(iso).getTime() + 8 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

function daysBetween(startIso: string | null, endIso: string | null): number | null {
  if (!startIso || !endIso) return null;
  const start = Date.parse(startIso);
  const end = Date.parse(endIso);
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return null;
  return (end - start) / MS_PER_DAY;
}

function average(nums: number[]): number | null {
  if (nums.length === 0) return null;
  return Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(2));
}

export interface SummaryMetrics {
  totalApplications: number;
  totalSubmitted: number;
  underReview: number;
  awaitingApplicantAction: number;
  approved: number;
  rejected: number;
  requiresCorrection: number;
  departmentalReview: number;
  registeredBusinesses: number | null;
  registeredApplicants: number | null;
  previousPeriodSubmitted: number | null;
  submittedDeltaPercent: number | null;
}

export function computeSummaryMetrics(params: {
  apps: AnalyticsAppRow[];
  totalApplicationsIncludingDrafts: number | null;
  registeredBusinesses: number | null;
  registeredApplicants: number | null;
  previousPeriodApps: AnalyticsAppRow[] | null;
}): SummaryMetrics {
  const { apps, totalApplicationsIncludingDrafts, registeredBusinesses, registeredApplicants, previousPeriodApps } = params;

  const totalSubmitted = apps.filter((a) => a.application_status !== "draft").length;
  const underReview = apps.filter((a) =>
    ["submitted", "initial_bplo_review", "for_final_bplo_review", "departmental_review_completed"].includes(
      a.application_status,
    ),
  ).length;
  const awaitingApplicantAction = apps.filter((a) =>
    ["pending_applicant_action", "returned_for_correction"].includes(a.application_status),
  ).length;
  const approved = apps.filter((a) => a.application_status === "approved").length;
  const rejected = apps.filter((a) => a.application_status === "rejected").length;
  const requiresCorrection = apps.filter((a) => a.application_status === "returned_for_correction").length;
  const departmentalReview = apps.filter((a) =>
    ["for_departmental_review", "department_review_in_progress", "pending_department_clarification"].includes(
      a.application_status,
    ),
  ).length;

  let previousPeriodSubmitted: number | null = null;
  let submittedDeltaPercent: number | null = null;
  if (previousPeriodApps) {
    previousPeriodSubmitted = previousPeriodApps.filter((a) => a.application_status !== "draft").length;
    if (previousPeriodSubmitted > 0) {
      submittedDeltaPercent = Number(
        (((totalSubmitted - previousPeriodSubmitted) / previousPeriodSubmitted) * 100).toFixed(1),
      );
    }
  }

  return {
    totalApplications: totalApplicationsIncludingDrafts ?? apps.length,
    totalSubmitted,
    underReview,
    awaitingApplicantAction,
    approved,
    rejected,
    requiresCorrection,
    departmentalReview,
    registeredBusinesses,
    registeredApplicants,
    previousPeriodSubmitted,
    submittedDeltaPercent,
  };
}

export interface ChartSeries {
  submittedOverTime: { date: string; count: number }[];
  byPermitType: { name: string; count: number }[];
  byStatus: { status: string; label: string; count: number }[];
  approvedVsRejected: { label: string; approved: number; rejected: number }[];
  byMonth: { month: string; count: number }[];
  byYear: { year: string; count: number }[];
}

export function computeChartSeries(apps: AnalyticsAppRow[]): ChartSeries {
  const byDate = new Map<string, number>();
  const byType = new Map<string, number>();
  const byStatusMap = new Map<string, number>();
  const byMonthMap = new Map<string, number>();
  const byYearMap = new Map<string, number>();

  for (const app of apps) {
    byType.set(app.permit_type_name, (byType.get(app.permit_type_name) ?? 0) + 1);
    byStatusMap.set(app.application_status, (byStatusMap.get(app.application_status) ?? 0) + 1);

    if (app.submitted_at) {
      const dateKey = manilaDateKey(app.submitted_at);
      byDate.set(dateKey, (byDate.get(dateKey) ?? 0) + 1);
      const monthKey = dateKey.slice(0, 7);
      byMonthMap.set(monthKey, (byMonthMap.get(monthKey) ?? 0) + 1);
      const yearKey = dateKey.slice(0, 4);
      byYearMap.set(yearKey, (byYearMap.get(yearKey) ?? 0) + 1);
    }
  }

  const submittedOverTime = [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, count]) => ({ date, count }));

  const byPermitType = [...byType.entries()]
    .sort(([, a], [, b]) => b - a)
    .map(([name, count]) => ({ name, count }));

  const byStatus = [...byStatusMap.entries()].map(([status, count]) => ({
    status,
    label: APPLICATION_STATUS_LABELS[status as DbApplicationStatus] ?? status,
    count,
  }));

  const byMonth = [...byMonthMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, count]) => ({ month, count }));

  const byYear = [...byYearMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([year, count]) => ({ year, count }));

  const approvedCount = apps.filter((a) => a.application_status === "approved").length;
  const rejectedCount = apps.filter((a) => a.application_status === "rejected").length;
  const approvedVsRejected =
    approvedCount > 0 || rejectedCount > 0
      ? [{ label: "Final Decisions", approved: approvedCount, rejected: rejectedCount }]
      : [];

  return {
    submittedOverTime,
    byPermitType,
    byStatus,
    approvedVsRejected,
    byMonth,
    byYear,
  };
}

export interface DepartmentPerformanceRow {
  departmentId: string;
  departmentName: string;
  departmentCode: string;
  isExternalAgency: boolean;
  totalAssigned: number;
  pending: number;
  completed: number;
  needsClarification: number;
  requiresCorrection: number;
  avgDurationCalendarDays: number | null;
  workloadSharePercent: number;
}

export function computeDepartmentPerformance(
  departments: AnalyticsDeptRow[],
  assignments: AnalyticsAssignmentRow[],
): DepartmentPerformanceRow[] {
  const activeAssignments = assignments.filter((a) => a.assignment_status !== "removed");
  const totalAll = activeAssignments.length;

  return departments.map((dept) => {
    const rows = activeAssignments.filter((a) => a.department_id === dept.id);
    const pending = rows.filter((r) => ["pending", "in_progress"].includes(r.assignment_status)).length;
    const completedRows = rows.filter((r) =>
      ["recommended_for_clearance", "completed", "not_recommended"].includes(r.assignment_status),
    );
    const needsClarification = rows.filter((r) => r.assignment_status === "needs_clarification").length;
    const requiresCorrection = rows.filter((r) => r.assignment_status === "requires_correction").length;

    // Only measure completed reviews with valid timestamps; do not penalize departments for pending clarification/correction.
    const durations = completedRows
      .map((r) => daysBetween(r.assigned_at, r.completed_at))
      .filter((d): d is number => d !== null);

    return {
      departmentId: dept.id,
      departmentName: dept.department_name,
      departmentCode: dept.department_code,
      isExternalAgency: dept.is_external_agency,
      totalAssigned: rows.length,
      pending,
      completed: completedRows.length,
      needsClarification,
      requiresCorrection,
      avgDurationCalendarDays: average(durations),
      workloadSharePercent: totalAll > 0 ? Number(((rows.length / totalAll) * 100).toFixed(1)) : 0,
    };
  });
}

export interface ProcessingPerformance {
  avgOverallCalendarDays: number | null;
  avgBploReviewCalendarDays: number | null;
  avgDepartmentalReviewCalendarDays: number | null;
  stageDurations: { stage: string; avgCalendarDays: number; sampleSize: number }[];
  withinTargetDate: number;
  exceededTargetDate: number;
}

export function computeProcessingPerformance(
  apps: AnalyticsAppRow[],
  history: AnalyticsHistoryRow[],
  assignments: AnalyticsAssignmentRow[],
): ProcessingPerformance {
  const overallDurations = apps
    .filter((a) => a.application_status === "approved" || a.application_status === "rejected")
    .map((a) => daysBetween(a.submitted_at, a.final_decision_at))
    .filter((d): d is number => d !== null);

  const deptDurations = assignments
    .filter(
      (a) =>
        a.assignment_status !== "removed" &&
        ["recommended_for_clearance", "completed", "not_recommended"].includes(a.assignment_status),
    )
    .map((a) => daysBetween(a.assigned_at, a.completed_at))
    .filter((d): d is number => d !== null);

  let withinTargetDate = 0;
  let exceededTargetDate = 0;
  for (const a of assignments) {
    if (a.assignment_status === "removed" || !a.target_date || !a.completed_at) continue;
    const completedDay = manilaDateKey(a.completed_at);
    if (completedDay <= a.target_date) withinTargetDate += 1;
    else exceededTargetDate += 1;
  }

  // Group history by application_id to compute valid stage transitions
  const historyByApp = new Map<string, AnalyticsHistoryRow[]>();
  for (const h of history) {
    const list = historyByApp.get(h.application_id) ?? [];
    list.push(h);
    historyByApp.set(h.application_id, list);
  }

  const stageBuckets = new Map<string, number[]>();
  const bploDurations: number[] = [];

  for (const app of apps) {
    const events = (historyByApp.get(app.id) ?? []).sort((a, b) => a.created_at.localeCompare(b.created_at));
    for (let i = 0; i < events.length - 1; i++) {
      const dur = daysBetween(events[i].created_at, events[i + 1].created_at);
      if (dur === null) continue;
      const stageName = APPLICATION_STATUS_LABELS[events[i].new_status as DbApplicationStatus] ?? events[i].new_status;
      const bucket = stageBuckets.get(stageName) ?? [];
      bucket.push(dur);
      stageBuckets.set(stageName, bucket);

      if (["submitted", "initial_bplo_review", "for_final_bplo_review"].includes(events[i].new_status)) {
        bploDurations.push(dur);
      }
    }
  }

  const stageDurations = [...stageBuckets.entries()].map(([stage, vals]) => ({
    stage,
    avgCalendarDays: average(vals) ?? 0,
    sampleSize: vals.length,
  }));

  return {
    avgOverallCalendarDays: average(overallDurations),
    avgBploReviewCalendarDays: average(bploDurations),
    avgDepartmentalReviewCalendarDays: average(deptDurations),
    stageDurations,
    withinTargetDate,
    exceededTargetDate,
  };
}

export interface ReportPayload {
  reportType: ReportType;
  title: string;
  municipality: string;
  reportingPeriod: string;
  appliedFilters: string[];
  generatedAt: string;
  columns: string[];
  rows: (string | number)[][];
  totals: Record<string, string | number>;
}

export function buildReportPayload(params: {
  reportType: ReportType;
  apps: AnalyticsAppRow[];
  summary: SummaryMetrics;
  charts: ChartSeries;
  deptPerf: DepartmentPerformanceRow[];
  processing: ProcessingPerformance;
  filters: AnalyticsFilter;
}): ReportPayload {
  const { reportType, apps, summary, charts, deptPerf, processing, filters } = params;
  const reportingPeriod =
    filters.dateFrom || filters.dateTo
      ? `${filters.dateFrom ?? "Start"} to ${filters.dateTo ?? "Present"}`
      : filters.year
        ? `Year ${filters.year}`
        : "All recorded dates";

  const appliedFilters: string[] = [];
  if (filters.status) appliedFilters.push(`Status: ${APPLICATION_STATUS_LABELS[filters.status]}`);
  if (filters.permitTypeId) appliedFilters.push(`Permit Type ID: ${filters.permitTypeId}`);
  if (filters.departmentId) appliedFilters.push(`Department ID: ${filters.departmentId}`);
  if (appliedFilters.length === 0) appliedFilters.push("None (all permitted records)");

  const base = {
    reportType,
    municipality: "Municipality of Rosario, Batangas",
    reportingPeriod,
    appliedFilters,
    generatedAt: new Date().toISOString(),
  };

  switch (reportType) {
    case "application_summary":
      return {
        ...base,
        title: "Application Summary Report",
        columns: ["Metric", "Count"],
        rows: [
          ["Total Permit Applications", summary.totalApplications],
          ["Submitted Applications", summary.totalSubmitted],
          ["Under BPLO Review", summary.underReview],
          ["Undergoing Departmental Review", summary.departmentalReview],
          ["Awaiting Applicant Action", summary.awaitingApplicantAction],
          ["Requires Correction", summary.requiresCorrection],
          ["Approved", summary.approved],
          ["Rejected", summary.rejected],
        ],
        totals: { "Total Applications": summary.totalApplications, "Total Submitted": summary.totalSubmitted },
      };

    case "permit_type":
      return {
        ...base,
        title: "Permit Type Report",
        columns: ["Permit Type", "Applications"],
        rows: charts.byPermitType.map((r) => [r.name, r.count]),
        totals: { "Total Permit Types": charts.byPermitType.length, "Total Applications": apps.length },
      };

    case "application_status":
      return {
        ...base,
        title: "Application Status Report",
        columns: ["Status", "Count"],
        rows: charts.byStatus.map((r) => [r.label, r.count]),
        totals: { "Total Applications": apps.length },
      };

    case "departmental_performance":
      return {
        ...base,
        title: "Departmental Performance Report",
        columns: [
          "Department",
          "Code",
          "Type",
          "Assigned",
          "Pending",
          "Completed",
          "Clarification",
          "Correction",
          "Avg Days (Calendar)",
        ],
        rows: deptPerf.map((d) => [
          d.departmentName,
          d.departmentCode,
          d.isExternalAgency ? "External Agency" : "Internal Department",
          d.totalAssigned,
          d.pending,
          d.completed,
          d.needsClarification,
          d.requiresCorrection,
          d.avgDurationCalendarDays ?? "N/A",
        ]),
        totals: {
          "Total Departments": deptPerf.length,
          "Total Assignments": deptPerf.reduce((s, d) => s + d.totalAssigned, 0),
        },
      };

    case "processing_time":
      return {
        ...base,
        title: "Application Processing Time Report",
        columns: ["Workflow Stage", "Avg Duration (Calendar Days)", "Sample Size"],
        rows: processing.stageDurations.map((s) => [s.stage, s.avgCalendarDays, s.sampleSize]),
        totals: {
          "Avg Overall (Calendar Days)": processing.avgOverallCalendarDays ?? "N/A",
          "Avg BPLO Review (Calendar Days)": processing.avgBploReviewCalendarDays ?? "N/A",
          "Avg Dept Review (Calendar Days)": processing.avgDepartmentalReviewCalendarDays ?? "N/A",
          "Within Target Date": processing.withinTargetDate,
          "Exceeded Target Date": processing.exceededTargetDate,
        },
      };

    case "approved_rejected": {
      const decided = apps.filter((a) => a.application_status === "approved" || a.application_status === "rejected");
      return {
        ...base,
        title: "Approved and Rejected Applications Report",
        columns: ["Reference Number", "Business Name", "Permit Type", "Decision", "Submitted At", "Decided At"],
        rows: decided.map((a) => [
          a.reference_number ?? "—",
          a.business_name ?? "—",
          a.permit_type_name,
          APPLICATION_STATUS_LABELS[a.application_status],
          a.submitted_at ? manilaDateKey(a.submitted_at) : "—",
          a.final_decision_at ? manilaDateKey(a.final_decision_at) : "—",
        ]),
        totals: { Approved: summary.approved, Rejected: summary.rejected, Total: decided.length },
      };
    }
  }
}
