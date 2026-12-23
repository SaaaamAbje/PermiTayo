import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth/dal";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { DataTable } from "@/components/ui/DataTable";
import { PhaseNotice } from "@/components/ui/Notices";
import { listRoutingRules } from "@/lib/routing/queries";
import { CreateRoutingRuleForm } from "@/components/routing/RoutingRuleForms";

export default async function AdminRoutingRulesPage({
  params,
}: PageProps<"/dashboard/[role]/routing-rules">) {
  const { role } = await params;
  if (role !== "admin") notFound();
  await requireRole("admin");

  const { rules, permitTypes, departments } = await listRoutingRules();

  return (
    <>
      <title>Routing Rules | Permitayo</title>
      <PageHeader
        title="Departmental Routing Rules"
        description="Configure which departments review each permit type and business category."
      />

      <div className="space-y-6">
        <PhaseNotice title="Configurable municipal routing">
          Routing rules are evaluated when BPLO personnel initiate departmental routing. If no rule matches an application,
          BPLO personnel manually select the appropriate departments.
        </PhaseNotice>

        <CreateRoutingRuleForm permitTypes={permitTypes} departments={departments} />

        <Card>
          <DataTable
            caption="Departmental routing rules"
            rows={rules}
            rowKey={(r) => r.id}
            empty="No routing rules configured yet."
            columns={[
              {
                key: "rule",
                header: "Rule",
                render: (r) => (
                  <div>
                    <span className="font-semibold text-slate-900">{r.rule_name}</span>
                    {r.description ? <p className="text-xs text-slate-500">{r.description}</p> : null}
                  </div>
                ),
              },
              {
                key: "permitType",
                header: "Permit Type",
                render: (r) => r.permit_types?.name ?? "—",
              },
              {
                key: "department",
                header: "Department",
                render: (r) => (
                  <span>
                    {r.departments?.department_name}{" "}
                    <span className="text-xs text-slate-500">({r.departments?.department_code})</span>
                  </span>
                ),
              },
              {
                key: "sequence",
                header: "Sequence",
                render: (r) => <Badge tone="neutral">Stage {r.review_sequence}</Badge>,
              },
              {
                key: "required",
                header: "Requirement",
                render: (r) => (
                  <Badge tone={r.is_required ? "brand" : "neutral"}>
                    {r.is_required ? "Mandatory" : "Optional"}
                  </Badge>
                ),
              },
              {
                key: "status",
                header: "Status",
                render: (r) => (
                  <Badge tone={r.is_active ? "success" : "neutral"}>
                    {r.is_active ? "Active" : "Inactive"}
                  </Badge>
                ),
              },
            ]}
          />
        </Card>
      </div>
    </>
  );
}
