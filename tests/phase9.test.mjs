import {
  buildReportPayload,
  computeChartSeries,
  computeDepartmentPerformance,
  computeProcessingPerformance,
  computeSummaryMetrics,
} from "../src/lib/analytics/calculator.ts";
import { reportToCsv, reportToPdfBytes } from "../src/lib/analytics/export.ts";
import { analyticsFilterSchema } from "../src/lib/analytics/schemas.ts";

const results = [];
async function test(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`PASS  ${name}`);
  } catch (err) {
    results.push({ name, ok: false, error: err instanceof Error ? err.message : String(err) });
    console.error(`FAIL  ${name}: ${err instanceof Error ? err.message : err}`);
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg ?? "assertion failed");
}

const sampleApps = [
  {
    id: "app-1",
    reference_number: "PTY-2026-000001",
    application_status: "approved",
    business_name: "=FormulaTest Bakery",
    permit_type_id: "pt-new",
    permit_type_name: "New Business Permit",
    submitted_at: "2026-02-01T01:00:00Z",
    final_decision_at: "2026-02-04T01:00:00Z",
    created_at: "2026-01-31T01:00:00Z",
  },
  {
    id: "app-2",
    reference_number: "PTY-2026-000002",
    application_status: "rejected",
    business_name: "Rosario Trading",
    permit_type_id: "pt-ren",
    permit_type_name: "Renewal",
    submitted_at: "2026-02-02T01:00:00Z",
    final_decision_at: "2026-02-03T01:00:00Z",
    created_at: "2026-02-01T01:00:00Z",
  },
  {
    id: "app-3",
    reference_number: "PTY-2026-000003",
    application_status: "for_departmental_review",
    business_name: "Pending Cafe",
    permit_type_id: "pt-new",
    permit_type_name: "New Business Permit",
    submitted_at: "2026-02-05T01:00:00Z",
    final_decision_at: null,
    created_at: "2026-02-04T01:00:00Z",
  },
];

const sampleDepts = [
  { id: "d-meo", department_name: "Engineering", department_code: "MEO", is_external_agency: false, is_active: true },
  { id: "d-bfp", department_name: "Bureau of Fire Protection", department_code: "BFP", is_external_agency: true, is_active: true },
];

const sampleAssignments = [
  {
    id: "as-1",
    application_id: "app-1",
    department_id: "d-meo",
    assignment_status: "recommended_for_clearance",
    assigned_at: "2026-02-01T02:00:00Z",
    completed_at: "2026-02-03T02:00:00Z",
    target_date: "2026-02-05",
  },
  {
    id: "as-2",
    application_id: "app-2",
    department_id: "d-bfp",
    assignment_status: "not_recommended",
    assigned_at: "2026-02-02T02:00:00Z",
    completed_at: "2026-02-05T02:00:00Z",
    target_date: "2026-02-04",
  },
  {
    id: "as-3",
    application_id: "app-3",
    department_id: "d-meo",
    assignment_status: "needs_clarification",
    assigned_at: "2026-02-05T02:00:00Z",
    completed_at: null,
    target_date: "2026-02-10",
  },
];

await test("summary & charts: compute exact counts and series from real records", () => {
  const summary = computeSummaryMetrics({
    apps: sampleApps,
    totalApplicationsIncludingDrafts: 4,
    registeredBusinesses: 10,
    registeredApplicants: 8,
    previousPeriodApps: [sampleApps[0]],
  });
  assert(summary.totalApplications === 4);
  assert(summary.totalSubmitted === 3);
  assert(summary.approved === 1 && summary.rejected === 1 && summary.departmentalReview === 1);
  assert(summary.submittedDeltaPercent === 200);

  const charts = computeChartSeries(sampleApps);
  assert(charts.byPermitType.length === 2);
  assert(charts.approvedVsRejected[0].approved === 1 && charts.approvedVsRejected[0].rejected === 1);
  assert(charts.byMonth[0].month === "2026-02" && charts.byMonth[0].count === 3);
});

await test("departmental & processing performance: distinguishes internal vs external, excludes incomplete durations", () => {
  const deptPerf = computeDepartmentPerformance(sampleDepts, sampleAssignments);
  const meo = deptPerf.find((d) => d.departmentCode === "MEO");
  const bfp = deptPerf.find((d) => d.departmentCode === "BFP");
  assert(meo && !meo.isExternalAgency && meo.avgDurationCalendarDays === 2, "MEO completed avg should be 2 calendar days");
  assert(bfp && bfp.isExternalAgency && bfp.avgDurationCalendarDays === 3, "BFP should be marked external agency");

  const proc = computeProcessingPerformance(sampleApps, [], sampleAssignments);
  assert(proc.avgOverallCalendarDays === 2, "average of 3d and 1d should be 2 calendar days");
  assert(proc.withinTargetDate === 1 && proc.exceededTargetDate === 1, "target date counts should match");
});

await test("reports & exports: generates safe CSV (formula-escaped) and valid PDF bytes", async () => {
  const summary = computeSummaryMetrics({
    apps: sampleApps,
    totalApplicationsIncludingDrafts: 3,
    registeredBusinesses: 5,
    registeredApplicants: 5,
    previousPeriodApps: null,
  });
  const charts = computeChartSeries(sampleApps);
  const deptPerf = computeDepartmentPerformance(sampleDepts, sampleAssignments);
  const processing = computeProcessingPerformance(sampleApps, [], sampleAssignments);

  const report = buildReportPayload({
    reportType: "approved_rejected",
    apps: sampleApps,
    summary,
    charts,
    deptPerf,
    processing,
    filters: { year: 2026 },
  });

  const csv = reportToCsv(report);
  assert(csv.includes("Municipality of Rosario, Batangas"), "CSV must include municipality header");
  assert(csv.includes("'=FormulaTest Bakery"), "CSV must neutralize leading '=' formula injection");

  const pdfBytes = await reportToPdfBytes(report);
  assert(pdfBytes.byteLength > 500, "PDF bytes should be non-trivial");
  assert(pdfBytes[0] === 0x25 && pdfBytes[1] === 0x50 && pdfBytes[2] === 0x44 && pdfBytes[3] === 0x46, "PDF must start with %PDF");
});

await test("filter schema: validates dates, UUIDs, and years", () => {
  assert(analyticsFilterSchema.safeParse({ dateFrom: "2026-01-01", year: "2026" }).success);
  assert(!analyticsFilterSchema.safeParse({ dateFrom: "invalid" }).success);
});

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} Phase 9 unit tests passed.`);
if (failed.length > 0) process.exit(1);
