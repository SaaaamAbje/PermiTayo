import Link from "next/link";
import { ClipboardCheck, Clock, Hourglass, ThumbsUp } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatCard } from "@/components/ui/StatCard";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { listDepartmentAssignments } from "@/lib/routing/queries";
import { ASSIGNMENT_STATUS_META } from "@/lib/routing/constants";

export async function ReviewerOverview() {
  const rows = await listDepartmentAssignments();
  const pending = rows.filter((r) => r.assignment_status === "pending").length;
  const inProgress = rows.filter((r) => r.assignment_status === "in_progress").length;
  const completed = rows.filter((r) =>
    ["recommended_for_clearance", "completed", "not_recommended"].includes(r.assignment_status),
  ).length;

  return (
    <>
      <PageHeader
        title="Department review workspace"
        description="Applications routed to your office for technical evaluation."
        actions={
          <Button href="/dashboard/department/reviews" size="sm">
            Open Review Queue
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Assigned total" value={String(rows.length)} icon={ClipboardCheck} accent="slate" />
        <StatCard label="Pending start" value={String(pending)} icon={Hourglass} />
        <StatCard label="In progress" value={String(inProgress)} icon={Clock} accent="gold" />
        <StatCard label="Completed" value={String(completed)} icon={ThumbsUp} accent="green" />
      </div>

      <Card className="mt-6">
        <CardHeader
          title="Recent assignments"
          action={
            <Button href="/dashboard/department/reviews" variant="ghost" size="sm">
              View all
            </Button>
          }
        />
        {rows.length === 0 ? (
          <CardBody>
            <p className="text-sm text-slate-600">No applications have been routed to your department yet.</p>
          </CardBody>
        ) : (
          <ul className="divide-y divide-slate-100">
            {rows.slice(0, 6).map((r) => {
              const st = ASSIGNMENT_STATUS_META[r.assignment_status] ?? ASSIGNMENT_STATUS_META.pending;
              return (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
                  <div>
                    <Link
                      href={`/dashboard/department/applications/${r.application_id}`}
                      className="font-semibold text-brand-700 hover:underline"
                    >
                      {r.permit_applications?.reference_number}
                    </Link>{" "}
                    · {r.permit_applications?.business_name}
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
