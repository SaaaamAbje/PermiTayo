import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  FileText,
  GitBranch,
  Send,
  Users,
  XCircle,
} from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { StatCard } from "@/components/ui/StatCard";
import { APPLICATION_STATUSES, APPLICATION_STATUS_LABELS } from "@/lib/applications/constants";
import { analyticsFilterSchema } from "@/lib/analytics/schemas";
import { getPhase9Analytics } from "@/lib/analytics/queries";
import { AnalyticsCharts } from "./AnalyticsCharts";
import { ReportExportControls } from "./ReportExportControls";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export async function AnalyticsDashboardView({
  basePath,
  searchParams,
}: {
  basePath: string;
  searchParams: SearchParams;
}) {
  const sp = await searchParams;
  const parsed = analyticsFilterSchema.safeParse({
    dateFrom: first(sp.dateFrom) || undefined,
    dateTo: first(sp.dateTo) || undefined,
    permitTypeId: first(sp.permitTypeId) || undefined,
    status: first(sp.status) || undefined,
    departmentId: first(sp.departmentId) || undefined,
    year: first(sp.year) || undefined,
  });

  const filters = parsed.success ? parsed.data : {};
  const data = await getPhase9Analytics(filters);
  const { summary, charts, deptPerformance, processing, permitTypes, departments } = data;

  const currentYear = new Date().getFullYear();
  const years = [currentYear, currentYear - 1, currentYear - 2];

  const submittedHint =
    summary.submittedDeltaPercent !== null
      ? `${summary.submittedDeltaPercent >= 0 ? "+" : ""}${summary.submittedDeltaPercent}% vs. previous period (${summary.previousPeriodSubmitted})`
      : undefined;

  return (
    <div className="space-y-6">
      <Card className="print:hidden">
        <CardHeader title="Filters" description="All metrics, charts, and exports reflect these filters." />
        <CardBody>
          <form method="GET" className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div>
              <label htmlFor="an-from" className="block text-xs font-medium text-slate-600">
                From date
              </label>
              <input
                id="an-from"
                type="date"
                name="dateFrom"
                defaultValue={filters.dateFrom ?? ""}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="an-to" className="block text-xs font-medium text-slate-600">
                To date
              </label>
              <input
                id="an-to"
                type="date"
                name="dateTo"
                defaultValue={filters.dateTo ?? ""}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="an-year" className="block text-xs font-medium text-slate-600">
                Year
              </label>
              <select
                id="an-year"
                name="year"
                defaultValue={filters.year ? String(filters.year) : ""}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900"
              >
                <option value="">All years</option>
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="an-type" className="block text-xs font-medium text-slate-600">
                Permit type
              </label>
              <select
                id="an-type"
                name="permitTypeId"
                defaultValue={filters.permitTypeId ?? ""}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900"
              >
                <option value="">All permit types</option>
                {permitTypes.map((pt) => (
                  <option key={pt.id} value={pt.id}>
                    {pt.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="an-status" className="block text-xs font-medium text-slate-600">
                Status
              </label>
              <select
                id="an-status"
                name="status"
                defaultValue={filters.status ?? ""}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900"
              >
                <option value="">All statuses</option>
                {APPLICATION_STATUSES.filter((s) => s !== "draft").map((s) => (
                  <option key={s} value={s}>
                    {APPLICATION_STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="an-dept" className="block text-xs font-medium text-slate-600">
                Department
              </label>
              <select
                id="an-dept"
                name="departmentId"
                defaultValue={filters.departmentId ?? ""}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900"
              >
                <option value="">All permitted departments</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.department_name} ({d.department_code})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-end gap-2 sm:col-span-3 lg:col-span-6">
              <Button type="submit" size="sm">
                Apply filters
              </Button>
              <Button href={basePath} size="sm" variant="ghost">
                Reset
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard label="Total permit applications" value={String(summary.totalApplications)} icon={FileText} />
        <StatCard label="Total submitted" value={String(summary.totalSubmitted)} hint={submittedHint} icon={Send} />
        <StatCard label="Under BPLO review" value={String(summary.underReview)} icon={Clock} accent="slate" />
        <StatCard label="Departmental review" value={String(summary.departmentalReview)} icon={GitBranch} accent="gold" />
        <StatCard label="Awaiting applicant" value={String(summary.awaitingApplicantAction)} icon={AlertTriangle} accent="gold" />
        <StatCard label="Requires correction" value={String(summary.requiresCorrection)} icon={AlertTriangle} accent="red" />
        <StatCard label="Approved" value={String(summary.approved)} icon={CheckCircle2} accent="green" />
        <StatCard label="Rejected" value={String(summary.rejected)} icon={XCircle} accent="red" />
        {summary.registeredBusinesses !== null ? (
          <StatCard label="Registered businesses" value={String(summary.registeredBusinesses)} icon={Building2} accent="slate" />
        ) : null}
        {summary.registeredApplicants !== null ? (
          <StatCard label="Registered applicants" value={String(summary.registeredApplicants)} icon={Users} accent="slate" />
        ) : null}
      </div>

      <AnalyticsCharts charts={charts} />

      <Card>
        <CardHeader
          title="Departmental performance"
          description="Average durations are measured in calendar days from assignment to completion (excluding pending clarification or correction)."
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[44rem] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <th className="px-4 py-3 font-semibold">Office</th>
                <th className="px-4 py-3 font-semibold">Type</th>
                <th className="px-4 py-3 font-semibold">Assigned</th>
                <th className="px-4 py-3 font-semibold">Pending</th>
                <th className="px-4 py-3 font-semibold">Completed</th>
                <th className="px-4 py-3 font-semibold">Clarification</th>
                <th className="px-4 py-3 font-semibold">Correction</th>
                <th className="px-4 py-3 font-semibold">Avg Calendar Days</th>
                <th className="px-4 py-3 font-semibold">Workload</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {deptPerformance.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-500">
                    No departmental assignments match the selected filters.
                  </td>
                </tr>
              ) : (
                deptPerformance.map((d) => (
                  <tr key={d.departmentId}>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {d.departmentName} <span className="text-xs text-slate-500">({d.departmentCode})</span>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={d.isExternalAgency ? "info" : "neutral"}>
                        {d.isExternalAgency ? "External Agency" : "Internal"}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">{d.totalAssigned}</td>
                    <td className="px-4 py-3">{d.pending}</td>
                    <td className="px-4 py-3">{d.completed}</td>
                    <td className="px-4 py-3">{d.needsClarification}</td>
                    <td className="px-4 py-3">{d.requiresCorrection}</td>
                    <td className="px-4 py-3">
                      {d.avgDurationCalendarDays !== null ? `${d.avgDurationCalendarDays} d` : "—"}
                    </td>
                    <td className="px-4 py-3">{d.workloadSharePercent}%</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Application processing performance"
          description="All durations are reported in calendar days using valid recorded timestamps (no working-day calendar configured)."
        />
        <CardBody className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="text-xs text-slate-500">Avg overall processing</p>
              <p className="mt-1 text-lg font-bold text-slate-900">
                {processing.avgOverallCalendarDays !== null ? `${processing.avgOverallCalendarDays} calendar days` : "—"}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="text-xs text-slate-500">Avg BPLO review</p>
              <p className="mt-1 text-lg font-bold text-slate-900">
                {processing.avgBploReviewCalendarDays !== null ? `${processing.avgBploReviewCalendarDays} calendar days` : "—"}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="text-xs text-slate-500">Avg departmental review</p>
              <p className="mt-1 text-lg font-bold text-slate-900">
                {processing.avgDepartmentalReviewCalendarDays !== null
                  ? `${processing.avgDepartmentalReviewCalendarDays} calendar days`
                  : "—"}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="text-xs text-slate-500">Completed within target date</p>
              <p className="mt-1 text-lg font-bold text-emerald-700">{processing.withinTargetDate}</p>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="text-xs text-slate-500">Exceeded target date</p>
              <p className="mt-1 text-lg font-bold text-red-700">{processing.exceededTargetDate}</p>
            </div>
          </div>

          {processing.stageDurations.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                    <th className="px-4 py-2 font-semibold">Workflow Stage</th>
                    <th className="px-4 py-2 font-semibold">Avg Duration (Calendar Days)</th>
                    <th className="px-4 py-2 font-semibold">Transitions Measured</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {processing.stageDurations.map((s) => (
                    <tr key={s.stage}>
                      <td className="px-4 py-2 font-medium text-slate-900">{s.stage}</td>
                      <td className="px-4 py-2">{s.avgCalendarDays} d</td>
                      <td className="px-4 py-2 text-slate-500">{s.sampleSize}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-slate-500">Not enough completed stage transitions to calculate stage averages.</p>
          )}
        </CardBody>
      </Card>

      <ReportExportControls
        apps={data.apps}
        summary={summary}
        charts={charts}
        deptPerf={deptPerformance}
        processing={processing}
        filters={filters}
      />
    </div>
  );
}
