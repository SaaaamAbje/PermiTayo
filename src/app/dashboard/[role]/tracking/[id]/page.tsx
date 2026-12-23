import { notFound } from "next/navigation";
import { AlertCircle, ArrowLeft, CheckCircle2, Circle, Clock } from "lucide-react";
import { requireRole } from "@/lib/auth/dal";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ApplicationStatusBadge } from "@/components/applications/StatusBadges";
import { APPLICATION_STATUS_LABELS } from "@/lib/applications/constants";
import type { DbApplicationStatus } from "@/lib/database.types";
import { formatDateTime } from "@/lib/format";
import { ASSIGNMENT_STATUS_META } from "@/lib/routing/constants";
import { computeApplicationStages } from "@/lib/notifications/constants";
import { getApplicantTrackingDetail } from "@/lib/notifications/queries";
import { RealtimeApplicationRefresh } from "@/components/tracking/RealtimeApplicationRefresh";

export default async function ApplicantTrackingDetailPage({
  params,
}: PageProps<"/dashboard/[role]/tracking/[id]">) {
  const { role, id } = await params;
  if (role !== "applicant") notFound();
  await requireRole("applicant");

  const detail = await getApplicantTrackingDetail(id);
  if (!detail) notFound();

  const { application: app, applicantId, history, assignments, requirements } = detail;
  const stages = computeApplicationStages(app.application_status as DbApplicationStatus);
  const outstandingReqs = requirements.filter(
    (r) => (r.isRequired && !r.uploaded) || r.status === "needs_resubmission",
  );
  const awaitingApplicant = ["pending_applicant_action", "returned_for_correction"].includes(
    app.application_status,
  );

  return (
    <>
      <title>{`Track ${app.reference_number ?? "Application"} | Permitayo`}</title>
      <RealtimeApplicationRefresh applicationId={app.id} />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Button href="/dashboard/applicant/tracking" variant="ghost" size="sm">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Status Tracker
        </Button>
        <div className="flex gap-2">
          <Button href={`/dashboard/applicant/applications/${app.id}`} variant="secondary" size="sm">
            Application Details
          </Button>
          <Button href={`/dashboard/applicant/applications/${app.id}/documents`} variant="primary" size="sm">
            Documents Checklist
          </Button>
        </div>
      </div>

      <PageHeader
        title={`Tracking: ${app.reference_number ?? "Draft"}`}
        description={`${app.business_name ?? app.business_establishments?.registered_business_name ?? "Business"} · ${app.permit_types?.name ?? "Permit"}`}
      />

      <div className="space-y-6">
        {awaitingApplicant || outstandingReqs.length > 0 ? (
          <div
            role="alert"
            className="flex gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <div>
              <p className="font-semibold">Action required from you</p>
              <p className="mt-0.5 text-amber-900">
                {awaitingApplicant
                  ? "This application requires your attention or document updates. Review the feedback and upload any requested files."
                  : `${outstandingReqs.length} required or flagged document(s) need your attention.`}
              </p>
              <div className="mt-2">
                <Button href={`/dashboard/applicant/applications/${app.id}/documents`} size="sm" variant="secondary">
                  Open Documents Checklist
                </Button>
              </div>
            </div>
          </div>
        ) : null}

        <Card>
          <CardHeader
            title="Workflow progress"
            description="Stages reflect your application's actual milestone state."
            action={<ApplicationStatusBadge status={app.application_status as DbApplicationStatus} />}
          />
          <CardBody>
            <ol className="grid gap-3 sm:grid-cols-5">
              {stages.map((st) => (
                <li
                  key={st.key}
                  className={`rounded-lg border p-3 text-sm ${
                    st.state === "completed"
                      ? "border-emerald-200 bg-emerald-50/70 text-emerald-950"
                      : st.state === "attention"
                        ? "border-amber-300 bg-amber-50 text-amber-950"
                        : st.state === "current"
                          ? "border-brand-300 bg-brand-50 text-brand-950"
                          : "border-slate-200 bg-slate-50 text-slate-500"
                  }`}
                >
                  <div className="mb-1 flex items-center gap-1.5 font-semibold">
                    {st.state === "completed" ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                    ) : st.state === "attention" ? (
                      <AlertCircle className="h-4 w-4 text-amber-600" aria-hidden="true" />
                    ) : st.state === "current" ? (
                      <Clock className="h-4 w-4 text-brand-700" aria-hidden="true" />
                    ) : (
                      <Circle className="h-4 w-4 text-slate-400" aria-hidden="true" />
                    )}
                    <span className="text-xs">{st.label}</span>
                  </div>
                  <span className="text-[11px] uppercase tracking-wide opacity-80">{st.state}</span>
                </li>
              ))}
            </ol>

            {app.final_decision_remarks ? (
              <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-800">
                <p className="font-semibold text-slate-900">Official BPLO Remarks</p>
                <p className="mt-0.5">{app.final_decision_remarks}</p>
              </div>
            ) : null}
          </CardBody>
        </Card>

        {assignments.length > 0 ? (
          <Card>
            <CardHeader
              title="Departmental review progress"
              description="Offices reviewing your application. Internal staff remarks remain confidential."
            />
            <ul className="divide-y divide-slate-100">
              {assignments.map((a) => {
                const meta = ASSIGNMENT_STATUS_META[a.assignment_status] ?? ASSIGNMENT_STATUS_META.pending;
                return (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
                    <div>
                      <span className="font-medium text-slate-900">
                        {a.departments?.department_name} ({a.departments?.department_code})
                      </span>
                      <span className="ml-2 text-xs text-slate-500">
                        Stage {a.review_sequence} · {a.is_required ? "Mandatory" : "Optional"}
                      </span>
                    </div>
                    <Badge tone={meta.tone}>{meta.label}</Badge>
                  </li>
                );
              })}
            </ul>
          </Card>
        ) : null}

        <Card>
          <CardHeader title={`Requirements status (${requirements.length})`} />
          <ul className="divide-y divide-slate-100">
            {requirements.map((req) => (
              <li key={req.id} className="space-y-1 px-5 py-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-slate-900">
                    {req.name} {req.isRequired ? "" : "(Optional)"}
                  </span>
                  <Badge
                    tone={
                      req.status === "accepted"
                        ? "success"
                        : req.status === "needs_resubmission"
                          ? "warning"
                          : req.uploaded
                            ? "info"
                            : "neutral"
                    }
                  >
                    {req.status.replace(/_/g, " ")}
                  </Badge>
                </div>
                {req.applicantComment ? (
                  <p className="text-xs text-amber-800">BPLO feedback: {req.applicantComment}</p>
                ) : null}
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <CardHeader title="Chronological timeline" description="Recorded application milestones, oldest first." />
          {history.length === 0 ? (
            <CardBody>
              <p className="text-sm text-slate-500">No milestones recorded yet.</p>
            </CardBody>
          ) : (
            <CardBody>
              <ol className="relative space-y-6 border-l-2 border-slate-200 pl-6">
                {history.map((h, i) => (
                  <li key={h.id} className="relative">
                    <span
                      className={
                        i === history.length - 1
                          ? "absolute -left-[33px] top-0.5 h-4 w-4 rounded-full border-2 border-brand-600 bg-white ring-4 ring-brand-100"
                          : "absolute -left-[33px] top-0.5 h-4 w-4 rounded-full border-2 border-emerald-500 bg-emerald-500"
                      }
                      aria-hidden="true"
                    />
                    <p className="text-sm font-semibold text-slate-900">
                      {h.previous_status
                        ? `${APPLICATION_STATUS_LABELS[h.previous_status]} → ${APPLICATION_STATUS_LABELS[h.new_status]}`
                        : APPLICATION_STATUS_LABELS[h.new_status]}
                    </p>
                    <p className="text-xs text-slate-500">
                      {formatDateTime(h.created_at)} ·{" "}
                      {h.changed_by === applicantId ? "You" : "Municipal / BPLO Personnel"}
                    </p>
                    {h.remarks ? <p className="mt-1 text-sm text-slate-700">{h.remarks}</p> : null}
                  </li>
                ))}
              </ol>
            </CardBody>
          )}
        </Card>
      </div>
    </>
  );
}
