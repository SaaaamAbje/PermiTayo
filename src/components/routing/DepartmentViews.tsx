import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireRole } from "@/lib/auth/dal";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataTable } from "@/components/ui/DataTable";
import { ApplicationStatusBadge } from "@/components/applications/StatusBadges";
import { APPLICATION_STATUSES, APPLICATION_STATUS_LABELS } from "@/lib/applications/constants";
import type { DbApplicationStatus } from "@/lib/database.types";
import { formatDate, formatDateTime } from "@/lib/format";
import {
  getDepartmentAssignmentDetail,
  getDepartmentHeadDashboardData,
  listBploRoutingQueue,
  listDepartmentAssignments,
} from "@/lib/routing/queries";
import { ASSIGNMENT_STATUS_META, PRIORITY_META } from "@/lib/routing/constants";
import { DepartmentReviewForm, HeadReviewerActions } from "./DepartmentReviewForms";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export async function BploRoutingQueueView({
  searchParams,
  basePath = "/dashboard/bplo/routing",
}: {
  searchParams: SearchParams;
  basePath?: string;
}) {
  await requireRole("bplo");
  const sp = await searchParams;
  const q = first(sp.q)?.trim() || undefined;
  const status = first(sp.status)?.trim() || undefined;

  const rows = await listBploRoutingQueue({ q, status });

  return (
    <Card>
      <CardHeader
        title="Submitted & in-progress applications"
        description="Inspect documents, route to reviewing departments, and complete final BPLO review."
      />
      <CardBody className="border-b border-slate-100">
        <form method="GET" className="grid gap-3 sm:grid-cols-3">
          <input
            type="search"
            name="q"
            defaultValue={q ?? ""}
            placeholder="Reference number or business name..."
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
          />
          <select
            name="status"
            defaultValue={status ?? ""}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
          >
            <option value="">All non-draft statuses</option>
            {APPLICATION_STATUSES.filter((s) => s !== "draft").map((s) => (
              <option key={s} value={s}>
                {APPLICATION_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
          <div className="flex gap-2">
            <Button type="submit" size="sm" variant="secondary" className="flex-1">
              Filter
            </Button>
            <Button href={basePath} size="sm" variant="ghost">
              Reset
            </Button>
          </div>
        </form>
      </CardBody>

      <DataTable
        caption="BPLO application queue"
        rows={rows}
        rowKey={(r) => r.id}
        empty="No matching applications."
        columns={[
          {
            key: "ref",
            header: "Reference",
            render: (r) => (
              <div>
                <span className="font-semibold text-slate-900">{r.reference_number}</span>
                <p className="text-xs text-slate-500">{r.business_name}</p>
              </div>
            ),
          },
          { key: "type", header: "Permit Type", render: (r) => r.permit_types?.name ?? "—" },
          {
            key: "status",
            header: "Status",
            render: (r) => <ApplicationStatusBadge status={r.application_status as DbApplicationStatus} />,
          },
          {
            key: "depts",
            header: "Departmental Reviews",
            render: (r) => {
              const active = (r.application_department_assignments ?? []).filter(
                (a) => a.assignment_status !== "removed",
              );
              if (active.length === 0) return <span className="text-xs text-slate-400">Not routed</span>;
              const done = active.filter((a) =>
                ["recommended_for_clearance", "completed", "not_recommended"].includes(a.assignment_status),
              ).length;
              return (
                <span className="text-xs font-medium text-slate-700">
                  {done}/{active.length} completed
                </span>
              );
            },
          },
          {
            key: "actions",
            header: "Actions",
            className: "text-right",
            render: (r) => (
              <div className="flex justify-end gap-2">
                <Button href={`/dashboard/bplo/applications/${r.id}/documents`} size="sm" variant="ghost">
                  Documents
                </Button>
                <Button href={`/dashboard/bplo/applications/${r.id}/routing`} size="sm" variant="secondary">
                  Routing
                </Button>
                <Button href={`/dashboard/bplo/applications/${r.id}/final-review`} size="sm" variant="primary">
                  Final Review
                </Button>
              </div>
            ),
          },
        ]}
      />
    </Card>
  );
}

export async function DepartmentReviewQueueView({ searchParams }: { searchParams: SearchParams }) {
  await requireRole("department");
  const sp = await searchParams;
  const q = first(sp.q)?.trim() || undefined;
  const status = first(sp.status)?.trim() || undefined;
  const priority = first(sp.priority)?.trim() || undefined;

  const rows = await listDepartmentAssignments({ q, status, priority });

  return (
    <Card>
      <CardHeader
        title="Assigned applications"
        description="Applications routed to your department for evaluation."
      />
      <CardBody className="border-b border-slate-100">
        <form method="GET" className="grid gap-3 sm:grid-cols-4">
          <input
            type="search"
            name="q"
            defaultValue={q ?? ""}
            placeholder="Reference or business name..."
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
          />
          <select
            name="status"
            defaultValue={status ?? ""}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
          >
            <option value="">All review statuses</option>
            {Object.entries(ASSIGNMENT_STATUS_META)
              .filter(([k]) => k !== "removed")
              .map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
          </select>
          <select
            name="priority"
            defaultValue={priority ?? ""}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
          >
            <option value="">All priorities</option>
            <option value="low">Low</option>
            <option value="normal">Normal</option>
            <option value="high">High</option>
            <option value="urgent">Urgent</option>
          </select>
          <div className="flex gap-2">
            <Button type="submit" size="sm" variant="secondary" className="flex-1">
              Filter
            </Button>
            <Button href="/dashboard/department/reviews" size="sm" variant="ghost">
              Reset
            </Button>
          </div>
        </form>
      </CardBody>

      <DataTable
        caption="Departmental review queue"
        rows={rows}
        rowKey={(r) => r.id}
        empty="No applications are currently assigned to your department."
        columns={[
          {
            key: "app",
            header: "Application",
            render: (r) => (
              <Link
                href={`/dashboard/department/applications/${r.application_id}`}
                className="font-semibold text-brand-700 hover:underline"
              >
                {r.permit_applications?.reference_number ?? "Application"}
                <span className="block text-xs font-normal text-slate-500">
                  {r.permit_applications?.business_name}
                </span>
              </Link>
            ),
          },
          { key: "dept", header: "Office", render: (r) => r.departments?.department_code ?? "—" },
          {
            key: "priority",
            header: "Priority",
            render: (r) => {
              const pr = PRIORITY_META[r.priority] ?? PRIORITY_META.normal;
              return <Badge tone={pr.tone}>{pr.label}</Badge>;
            },
          },
          {
            key: "status",
            header: "Review Status",
            render: (r) => {
              const st = ASSIGNMENT_STATUS_META[r.assignment_status] ?? ASSIGNMENT_STATUS_META.pending;
              return <Badge tone={st.tone}>{st.label}</Badge>;
            },
          },
          {
            key: "target",
            header: "Target Date",
            hideOnMobile: true,
            render: (r) => (r.target_date ? formatDate(r.target_date) : "—"),
          },
          {
            key: "act",
            header: "",
            className: "text-right",
            render: (r) => (
              <Button href={`/dashboard/department/applications/${r.application_id}`} size="sm" variant="secondary">
                Review
              </Button>
            ),
          },
        ]}
      />
    </Card>
  );
}

export async function DepartmentApplicationReviewView({
  applicationId,
  role,
}: {
  applicationId: string;
  role: "department" | "department-head";
}) {
  const detail = await getDepartmentAssignmentDetail(applicationId);
  if (!detail) notFound();

  const { application: app, assignments, documents } = detail;
  const activeAssignment = assignments[0];

  return (
    <div className="space-y-6">
      <div>
        <Button
          href={role === "department-head" ? "/dashboard/department-head/approvals" : "/dashboard/department/reviews"}
          variant="ghost"
          size="sm"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to queue
        </Button>
      </div>

      <Card>
        <CardHeader
          title={`${app.reference_number} · ${app.business_name ?? "Business"}`}
          description={`${app.permit_types?.name ?? "Permit"} · Submitted ${app.submitted_at ? formatDateTime(app.submitted_at) : "—"}`}
          action={<ApplicationStatusBadge status={app.application_status as DbApplicationStatus} />}
        />
        <CardBody>
          <dl className="grid gap-4 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-slate-500">Registered business name</dt>
              <dd className="font-medium text-slate-900">
                {app.business_establishments?.registered_business_name ?? app.business_name ?? "—"}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Nature of business</dt>
              <dd className="font-medium text-slate-900">{app.nature_of_business ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Business address</dt>
              <dd className="font-medium text-slate-900">{app.business_address ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Ownership type</dt>
              <dd className="font-medium text-slate-900">
                {app.business_establishments?.ownership_type ?? "—"}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Employees</dt>
              <dd className="font-medium text-slate-900">
                {app.business_establishments?.employee_count ?? "—"}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Applicant remarks</dt>
              <dd className="font-medium text-slate-900">{app.applicant_remarks ?? "None"}</dd>
            </div>
          </dl>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title={`Supporting documents (${documents.length})`} />
        {documents.length === 0 ? (
          <CardBody>
            <p className="text-sm text-slate-500">No documents uploaded.</p>
          </CardBody>
        ) : (
          <ul className="divide-y divide-slate-100">
            {documents.map((d) => {
              const check = d.document_verification_results?.[0];
              return (
                <li key={d.id} className="space-y-1 px-5 py-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-slate-900">
                      {d.permit_requirements?.name ?? "Requirement"}{" "}
                      <span className="text-xs font-normal text-slate-500">({d.original_filename})</span>
                    </span>
                    <div className="flex gap-2">
                      <Badge tone={d.document_status === "accepted" ? "success" : "info"}>
                        {d.document_status}
                      </Badge>
                      {check?.overall_result ? (
                        <Badge tone="neutral">AI check: {check.overall_result}</Badge>
                      ) : null}
                    </div>
                  </div>
                  {check?.summary ? <p className="text-xs text-slate-600">{check.summary}</p> : null}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {activeAssignment ? (
        <>
          <DepartmentReviewForm
            assignmentId={activeAssignment.id}
            applicationId={app.id}
            assignmentStatus={activeAssignment.assignment_status}
          />

          <Card>
            <CardHeader title="Previous departmental review submissions" />
            {(activeAssignment.departmental_reviews ?? []).length === 0 ? (
              <CardBody>
                <p className="text-sm text-slate-500">No findings recorded for this assignment yet.</p>
              </CardBody>
            ) : (
              <ul className="divide-y divide-slate-100">
                {(activeAssignment.departmental_reviews ?? []).map((rev) => (
                  <li key={rev.id} className="space-y-1 px-5 py-3 text-sm">
                    <div className="flex items-center justify-between">
                      <Badge tone="brand">{rev.review_outcome.replace(/_/g, " ")}</Badge>
                      <span className="text-xs text-slate-500">
                        {formatDateTime(rev.submitted_at)} · {rev.reviewer?.full_name ?? "Reviewer"}
                      </span>
                    </div>
                    <p className="text-slate-800">{rev.findings}</p>
                    {rev.recommendations ? (
                      <p className="text-xs text-slate-600">
                        <strong>Recommendation:</strong> {rev.recommendations}
                      </p>
                    ) : null}
                    {rev.internal_remarks ? (
                      <p className="text-xs text-slate-500">
                        <strong>Internal remarks:</strong> {rev.internal_remarks}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      ) : null}
    </div>
  );
}

export async function DepartmentHeadApprovalsView() {
  await requireRole("department-head");
  const data = await getDepartmentHeadDashboardData();

  return (
    <Card>
      <CardHeader
        title="Departmental workload & oversight"
        description="Assign or reassign reviewers within your department, monitor overdue reviews, and return incomplete reviews."
      />
      <DataTable
        caption="Department head oversight"
        rows={data.assignments}
        rowKey={(r) => r.id}
        empty="No applications are currently assigned to your department."
        columns={[
          {
            key: "app",
            header: "Application",
            render: (r) => (
              <Link
                href={`/dashboard/department-head/applications/${r.application_id}`}
                className="font-semibold text-brand-700 hover:underline"
              >
                {r.permit_applications?.reference_number ?? "Application"}
                <span className="block text-xs font-normal text-slate-500">
                  {r.permit_applications?.business_name}
                </span>
              </Link>
            ),
          },
          {
            key: "status",
            header: "Status",
            render: (r) => {
              const st = ASSIGNMENT_STATUS_META[r.assignment_status] ?? ASSIGNMENT_STATUS_META.pending;
              return <Badge tone={st.tone}>{st.label}</Badge>;
            },
          },
          {
            key: "target",
            header: "Target Date",
            hideOnMobile: true,
            render: (r) => (r.target_date ? formatDate(r.target_date) : "—"),
          },
          {
            key: "manage",
            header: "Reviewer & Actions",
            render: (r) => {
              const deptMembers = data.members
                .filter((m) => m.department_id === r.department_id && m.profiles)
                .map((m) => ({ profile_id: m.profile_id, full_name: m.profiles!.full_name }));
              return (
                <HeadReviewerActions
                  assignmentId={r.id}
                  applicationId={r.application_id}
                  currentAssigneeId={r.assigned_to}
                  members={deptMembers}
                />
              );
            },
          },
        ]}
      />
    </Card>
  );
}
