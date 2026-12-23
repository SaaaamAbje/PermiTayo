import Link from "next/link";
import { AlertTriangle, CheckCircle2, Stamp, Users } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatCard } from "@/components/ui/StatCard";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { getDepartmentHeadDashboardData } from "@/lib/routing/queries";
import { ASSIGNMENT_STATUS_META } from "@/lib/routing/constants";

export async function HeadOverview() {
  const data = await getDepartmentHeadDashboardData();

  return (
    <>
      <PageHeader
        title="Department head dashboard"
        description="Oversee departmental assignments, reviewer workload, and recommendations."
        actions={
          <Button href="/dashboard/department-head/approvals" size="sm">
            Manage Department Reviews
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total assignments" value={String(data.stats.total)} icon={Stamp} />
        <StatCard label="Pending / In progress" value={String(data.stats.pending)} icon={Users} accent="slate" />
        <StatCard label="Overdue" value={String(data.stats.overdue)} icon={AlertTriangle} accent="red" />
        <StatCard label="Completed" value={String(data.stats.completed)} icon={CheckCircle2} accent="green" />
      </div>

      <Card className="mt-6">
        <CardHeader
          title="Recent departmental assignments"
          action={
            <Button href="/dashboard/department-head/approvals" variant="ghost" size="sm">
              Oversight view
            </Button>
          }
        />
        {data.assignments.length === 0 ? (
          <CardBody>
            <p className="text-sm text-slate-600">No applications assigned to your department yet.</p>
          </CardBody>
        ) : (
          <ul className="divide-y divide-slate-100">
            {data.assignments.slice(0, 6).map((r) => {
              const st = ASSIGNMENT_STATUS_META[r.assignment_status] ?? ASSIGNMENT_STATUS_META.pending;
              return (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
                  <div>
                    <Link
                      href={`/dashboard/department-head/applications/${r.application_id}`}
                      className="font-semibold text-brand-700 hover:underline"
                    >
                      {r.permit_applications?.reference_number}
                    </Link>{" "}
                    · {r.permit_applications?.business_name}
                    <span className="ml-2 text-xs text-slate-500">
                      ({r.assignee?.full_name ?? "Unassigned"})
                    </span>
                  </div>
                  <Badge tone={st.tone}>{st.label}</Badge>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}
