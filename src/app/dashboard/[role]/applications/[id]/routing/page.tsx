import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireRole } from "@/lib/auth/dal";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ApplicationStatusBadge } from "@/components/applications/StatusBadges";
import { formatDateTime } from "@/lib/format";
import { getBploApplicationRoutingData } from "@/lib/routing/queries";
import { ASSIGNMENT_STATUS_META, PRIORITY_META } from "@/lib/routing/constants";
import { BploAssignDepartmentForm, RemoveAssignmentButton } from "@/components/routing/BploRoutingForms";

export default async function BploApplicationRoutingPage({
  params,
}: PageProps<"/dashboard/[role]/applications/[id]/routing">) {
  const { role, id } = await params;
  if (role !== "bplo") notFound();
  await requireRole("bplo");

  const data = await getBploApplicationRoutingData(id);
  if (!data) notFound();

  const { application: app, assignments, suggestedRules, activeDepartments, departmentMembers, documents, routingHistory } = data;
  const assignedDepartmentIds = assignments.map((a) => a.department_id);

  return (
    <>
      <title>{`Routing · ${app.reference_number} | Permitayo`}</title>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Button href="/dashboard/bplo/routing" variant="ghost" size="sm">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Departmental Routing
        </Button>
        <div className="flex gap-2">
          <Button href={`/dashboard/bplo/applications/${app.id}/documents`} variant="secondary" size="sm">
            Documents &amp; AI Checks
          </Button>
          <Button href={`/dashboard/bplo/applications/${app.id}/final-review`} variant="primary" size="sm">
            Final BPLO Review
          </Button>
        </div>
      </div>

      <PageHeader
        title={`Routing: ${app.reference_number}`}
        description={`${app.business_name ?? "Business"} · ${app.permit_types?.name ?? "Permit"}`}
      />

      <div className="space-y-6">
        <Card>
          <CardHeader
            title="Application summary"
            action={<ApplicationStatusBadge status={app.application_status} />}
          />
          <CardBody>
            <dl className="grid gap-4 text-sm sm:grid-cols-4">
              <div>
                <dt className="text-slate-500">Business name</dt>
                <dd className="font-medium text-slate-900">{app.business_name ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Permit type</dt>
                <dd className="font-medium text-slate-900">{app.permit_types?.name ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Submitted</dt>
                <dd className="font-medium text-slate-900">{app.submitted_at ? formatDateTime(app.submitted_at) : "—"}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Documents uploaded</dt>
                <dd className="font-medium text-slate-900">{documents.length} current files</dd>
              </div>
            </dl>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title={`Current departmental assignments (${assignments.length})`}
            description="Track each assigned department's progress. Same sequence = parallel; higher sequence waits for lower."
          />
          {assignments.length === 0 ? (
            <CardBody>
              <p className="text-sm text-slate-500">No departments assigned yet.</p>
            </CardBody>
          ) : (
            <ul className="divide-y divide-slate-100">
              {assignments.map((a) => {
                const st = ASSIGNMENT_STATUS_META[a.assignment_status] ?? ASSIGNMENT_STATUS_META.pending;
                const pr = PRIORITY_META[a.priority] ?? PRIORITY_META.normal;
                return (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-sm">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-900">
                          {a.departments?.department_name} ({a.departments?.department_code})
                        </span>
                        <Badge tone={st.tone}>{st.label}</Badge>
                        <Badge tone={pr.tone}>{pr.label}</Badge>
                        <Badge tone="neutral">Stage {a.review_sequence}</Badge>
                        <Badge tone={a.is_required ? "brand" : "neutral"}>
                          {a.is_required ? "Mandatory" : "Optional"}
                        </Badge>
                      </div>
                      <p className="text-xs text-slate-500">
                        Reviewer: {a.assignee?.full_name ?? "Unassigned"}
                        {a.target_date ? ` · Target: ${a.target_date}` : ""}
                      </p>
                    </div>
                    <RemoveAssignmentButton
                      assignmentId={a.id}
                      applicationId={app.id}
                      departmentName={a.departments?.department_name ?? "department"}
                    />
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <BploAssignDepartmentForm
          applicationId={app.id}
          activeDepartments={activeDepartments}
          departmentMembers={departmentMembers}
          suggestedRules={suggestedRules}
          assignedDepartmentIds={assignedDepartmentIds}
        />

        <Card>
          <CardHeader title="Routing history" />
          {routingHistory.length === 0 ? (
            <CardBody>
              <p className="text-sm text-slate-500">No routing events recorded yet.</p>
            </CardBody>
          ) : (
            <ul className="divide-y divide-slate-100">
              {routingHistory.map((h) => (
                <li key={h.id} className="px-5 py-3 text-sm">
                  <p className="font-medium text-slate-900">{h.remarks ?? h.action}</p>
                  <p className="text-xs text-slate-500">
                    {formatDateTime(h.created_at)} · {h.actor?.full_name ?? "BPLO"}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
