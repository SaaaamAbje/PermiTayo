import Link from "next/link";
import { notFound } from "next/navigation";
import { MapPin } from "lucide-react";
import { requireRole } from "@/lib/auth/dal";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ApplicationStatusBadge } from "@/components/applications/StatusBadges";
import { formatDateTime } from "@/lib/format";
import { listApplicantTrackingApplications } from "@/lib/notifications/queries";
import type { DbApplicationStatus } from "@/lib/database.types";

export default async function ApplicantTrackingListPage({
  params,
}: PageProps<"/dashboard/[role]/tracking">) {
  const { role } = await params;
  if (role !== "applicant") notFound();
  await requireRole("applicant");

  const apps = await listApplicantTrackingApplications();

  return (
    <>
      <title>Status Tracker | Permitayo</title>
      <PageHeader
        title="Application Status Tracker"
        description="Follow your submitted business permit applications through BPLO intake, departmental reviews, and final assessment."
      />

      {apps.length === 0 ? (
        <Card>
          <CardBody className="flex flex-col items-center gap-3 py-12 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-brand-700">
              <MapPin className="h-6 w-6" aria-hidden="true" />
            </span>
            <h2 className="text-base font-semibold text-slate-900">No submitted applications to track</h2>
            <p className="max-w-md text-sm text-slate-600">
              Once you submit a business permit application, you can track its progress and departmental reviews here.
            </p>
            <Button href="/dashboard/applicant/applications">Go to My Applications</Button>
          </CardBody>
        </Card>
      ) : (
        <Card>
          <CardHeader title={`Submitted applications (${apps.length})`} />
          <ul className="divide-y divide-slate-100">
            {apps.map((app) => {
              const activeDepts = (app.application_department_assignments ?? []).filter(
                (a) => a.assignment_status !== "removed",
              );
              const doneDepts = activeDepts.filter((a) =>
                ["recommended_for_clearance", "completed", "not_recommended"].includes(a.assignment_status),
              ).length;
              const needsAttention = ["pending_applicant_action", "returned_for_correction"].includes(
                app.application_status,
              );

              return (
                <li key={app.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 text-sm">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/dashboard/applicant/tracking/${app.id}`}
                        className="font-semibold text-brand-700 hover:underline"
                      >
                        {app.reference_number}
                      </Link>
                      <span className="font-medium text-slate-900">
                        {app.business_name ?? app.business_establishments?.registered_business_name}
                      </span>
                      {needsAttention ? <Badge tone="warning">Action required</Badge> : null}
                    </div>
                    <p className="text-xs text-slate-500">
                      {app.permit_types?.name} · Submitted{" "}
                      {app.submitted_at ? formatDateTime(app.submitted_at) : "—"} · Updated{" "}
                      {formatDateTime(app.updated_at)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    {activeDepts.length > 0 ? (
                      <span className="text-xs text-slate-600">
                        Departments: {doneDepts}/{activeDepts.length} completed
                      </span>
                    ) : null}
                    <ApplicationStatusBadge status={app.application_status as DbApplicationStatus} />
                    <Button href={`/dashboard/applicant/tracking/${app.id}`} size="sm" variant="secondary">
                      Track progress
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </>
  );
}
