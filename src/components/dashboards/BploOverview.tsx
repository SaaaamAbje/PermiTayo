import Link from "next/link";
import { CheckCircle2, Clock, GitBranch, Inbox } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatCard } from "@/components/ui/StatCard";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { ApplicationStatusBadge } from "@/components/applications/StatusBadges";
import type { DbApplicationStatus } from "@/lib/database.types";
import { formatDateTime } from "@/lib/format";
import { getBploOverviewStats } from "@/lib/routing/queries";

export async function BploOverview() {
  const stats = await getBploOverviewStats();

  return (
    <>
      <PageHeader
        title="BPLO workspace"
        description="Intake, verify requirements, route to departments, and conduct final human assessment."
        actions={
          <Button href="/dashboard/bplo/routing" size="sm">
            <GitBranch className="h-4 w-4" aria-hidden="true" />
            Departmental Routing
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard label="Awaiting BPLO intake" value={String(stats.awaitingIntake)} icon={Inbox} />
        <StatCard
          label="In departmental review"
          value={String(stats.inDepartmentalReview)}
          icon={Clock}
          accent="gold"
        />
        <StatCard
          label="Ready for final BPLO review"
          value={String(stats.readyForFinalReview)}
          icon={CheckCircle2}
          accent="green"
        />
      </div>

      <Card className="mt-6">
        <CardHeader
          title="Recent submitted applications"
          action={
            <Button href="/dashboard/bplo/queue" variant="ghost" size="sm">
              View queue
            </Button>
          }
        />
        {stats.recent.length === 0 ? (
          <CardBody>
            <p className="text-sm text-slate-600">No submitted applications yet.</p>
          </CardBody>
        ) : (
          <ul className="divide-y divide-slate-100">
            {stats.recent.map((app) => (
              <li key={app.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-sm">
                <div>
                  <Link
                    href={`/dashboard/bplo/applications/${app.id}/routing`}
                    className="font-semibold text-brand-700 hover:underline"
                  >
                    {app.reference_number}
                  </Link>{" "}
                  · <span className="font-medium text-slate-900">{app.business_name}</span>
                  <p className="text-xs text-slate-500">
                    {app.permit_types?.name} · Submitted {app.submitted_at ? formatDateTime(app.submitted_at) : "—"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <ApplicationStatusBadge status={app.application_status as DbApplicationStatus} />
                  <Button href={`/dashboard/bplo/applications/${app.id}/routing`} size="sm" variant="secondary">
                    Route
                  </Button>
                  <Button href={`/dashboard/bplo/applications/${app.id}/final-review`} size="sm" variant="ghost">
                    Final Review
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
