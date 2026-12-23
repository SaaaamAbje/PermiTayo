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
import { ASSIGNMENT_STATUS_META } from "@/lib/routing/constants";
import { BploFinalDecisionForm } from "@/components/routing/BploRoutingForms";

export default async function BploFinalReviewPage({
  params,
}: PageProps<"/dashboard/[role]/applications/[id]/final-review">) {
  const { role, id } = await params;
  if (role !== "bplo") notFound();
  await requireRole("bplo");

  const data = await getBploApplicationRoutingData(id);
  if (!data) notFound();

  const { application: app, assignments, documents, statusHistory } = data;
  const hasIncompleteRequired = assignments.some(
    (a) =>
      a.is_required &&
      ["pending", "in_progress", "needs_clarification", "requires_correction"].includes(a.assignment_status),
  );

  return (
    <>
      <title>{`Final Review · ${app.reference_number} | Permitayo`}</title>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Button href={`/dashboard/bplo/applications/${app.id}/routing`} variant="ghost" size="sm">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Routing
        </Button>
        <Button href={`/dashboard/bplo/applications/${app.id}/documents`} variant="secondary" size="sm">
          View Documents &amp; AI Verification
        </Button>
      </div>

      <PageHeader
        title={`Final BPLO Review: ${app.reference_number}`}
        description={`${app.business_name ?? "Business"} · ${app.permit_types?.name ?? "Permit"}`}
      />

      <div className="space-y-6">
        <Card>
          <CardHeader title="Application & business overview" action={<ApplicationStatusBadge status={app.application_status} />} />
          <CardBody>
            <dl className="grid gap-4 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-slate-500">Business name</dt>
                <dd className="font-medium text-slate-900">{app.business_name ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Owner</dt>
                <dd className="font-medium text-slate-900">{app.business_establishments?.owner_full_name ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Address</dt>
                <dd className="font-medium text-slate-900">{app.business_address ?? "—"}</dd>
              </div>
            </dl>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title={`Departmental recommendations (${assignments.length})`} />
          {assignments.length === 0 ? (
            <CardBody>
              <p className="text-sm text-slate-500">No departmental reviews were assigned.</p>
            </CardBody>
          ) : (
            <ul className="divide-y divide-slate-100">
              {assignments.map((a) => {
                const st = ASSIGNMENT_STATUS_META[a.assignment_status] ?? ASSIGNMENT_STATUS_META.pending;
                const latestReview = a.departmental_reviews?.[0];
                return (
                  <li key={a.id} className="space-y-2 px-5 py-4 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">
                        {a.departments?.department_name} ({a.departments?.department_code})
                      </span>
                      <div className="flex gap-2">
                        <Badge tone={a.is_required ? "brand" : "neutral"}>
                          {a.is_required ? "Mandatory" : "Optional"}
                        </Badge>
                        <Badge tone={st.tone}>{st.label}</Badge>
                      </div>
                    </div>
                    {latestReview ? (
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 space-y-1">
                        <p>
                          <strong>Findings:</strong> {latestReview.findings}
                        </p>
                        {latestReview.recommendations ? (
                          <p>
                            <strong>Recommendations:</strong> {latestReview.recommendations}
                          </p>
                        ) : null}
                        {latestReview.internal_remarks ? (
                          <p className="text-slate-500">
                            <strong>Internal remarks:</strong> {latestReview.internal_remarks}
                          </p>
                        ) : null}
                        <p className="text-slate-500">
                          Submitted by {latestReview.reviewer?.full_name ?? "Reviewer"} on{" "}
                          {formatDateTime(latestReview.submitted_at)}
                        </p>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500">No review findings submitted yet.</p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader title={`Document & AI verification summary (${documents.length})`} />
          <ul className="divide-y divide-slate-100">
            {documents.map((d) => {
              const latestCheck = d.document_verification_results?.[0];
              return (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
                  <div>
                    <span className="font-medium text-slate-900">{d.permit_requirements?.name ?? "Requirement"}</span>
                    <span className="ml-2 text-xs text-slate-500">({d.original_filename})</span>
                  </div>
                  <div className="flex gap-2">
                    <Badge tone={d.document_status === "accepted" ? "success" : d.document_status === "needs_resubmission" ? "warning" : "info"}>
                      {d.document_status}
                    </Badge>
                    {latestCheck?.overall_result ? (
                      <Badge tone="neutral">AI: {latestCheck.overall_result}</Badge>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>

        <BploFinalDecisionForm
          applicationId={app.id}
          currentStatus={app.application_status}
          hasIncompleteRequired={hasIncompleteRequired}
        />

        <Card>
          <CardHeader title="Application status history" />
          <ul className="divide-y divide-slate-100">
            {statusHistory.map((h) => (
              <li key={h.id} className="px-5 py-3 text-sm">
                <p className="font-medium text-slate-900">
                  {h.previous_status ? `${h.previous_status} → ` : ""}
                  {h.new_status}
                </p>
                {h.remarks ? <p className="text-xs text-slate-600">{h.remarks}</p> : null}
                <p className="text-xs text-slate-400">
                  {formatDateTime(h.created_at)} · {h.actor?.full_name ?? "System"}
                </p>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
