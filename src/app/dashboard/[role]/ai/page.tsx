import { notFound } from "next/navigation";
import { Activity, AlertTriangle, Cpu, Wrench } from "lucide-react";
import { requireRole } from "@/lib/auth/dal";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatCard } from "@/components/ui/StatCard";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { formatDateTime } from "@/lib/format";
import { getAiMonitoringData } from "@/lib/ai/queries";
import { getAiProviders } from "@/lib/ai/providers/gemini";
import { DB_ROLE_LABELS, type RoleId } from "@/lib/roles";

const RUN_STATUS_TONE = {
  running: "brand",
  completed: "success",
  failed: "danger",
  timed_out: "warning",
} as const;

const ACTION_STATUS_TONE = {
  succeeded: "success",
  failed: "danger",
  denied: "warning",
} as const;

export default async function AdminAiMonitoringPage({
  params,
  searchParams,
}: PageProps<"/dashboard/[role]/ai">) {
  const { role } = await params;
  if (role !== "admin") notFound();
  await requireRole("admin");

  const sp = await searchParams;
  const statusFilter =
    typeof sp.status === "string" && ["running", "completed", "failed", "timed_out"].includes(sp.status)
      ? (sp.status as "running" | "completed" | "failed" | "timed_out")
      : undefined;
  const roleFilter = typeof sp.role === "string" && sp.role ? sp.role : undefined;
  const dateFrom = typeof sp.dateFrom === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.dateFrom) ? sp.dateFrom : undefined;
  const page = typeof sp.page === "string" ? Math.max(1, Number(sp.page) || 1) : 1;

  const [data, providers] = await Promise.all([
    getAiMonitoringData({ status: statusFilter, role: roleFilter, dateFrom, page }),
    Promise.resolve(getAiProviders()),
  ]);

  return (
    <>
      <title>AI Monitoring | Permitayo</title>
      <PageHeader
        title="AI Administration & Monitoring"
        description="Read-only audit of AI agent runs, tool executions, and RAG retrieval metadata."
        actions={
          <Button href="/dashboard/admin/knowledge-base" variant="secondary" size="sm">
            Manage Knowledge Base
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total AI runs" value={String(data.stats.totalRuns)} icon={Activity} />
        <StatCard label="Failed / Timed out" value={String(data.stats.failedRuns)} icon={AlertTriangle} accent="red" />
        <StatCard label="Tool executions" value={String(data.stats.totalActions)} icon={Wrench} accent="slate" />
        <StatCard
          label="AI provider"
          value={providers.configured ? "Connected" : "Not set"}
          hint={providers.chat?.model ?? "GEMINI_API_KEY missing"}
          icon={Cpu}
          accent={providers.configured ? "green" : "gold"}
        />
      </div>

      <div className="mt-6 space-y-6">
        <Card>
          <CardHeader
            title="AI agent runs"
            description="Historical execution logs are immutable and cannot be edited or deleted."
          />
          <CardBody className="border-b border-slate-100">
            <form method="GET" className="grid gap-3 sm:grid-cols-4">
              <select
                name="status"
                defaultValue={statusFilter ?? ""}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              >
                <option value="">All statuses</option>
                <option value="completed">Completed</option>
                <option value="failed">Failed</option>
                <option value="timed_out">Timed out</option>
                <option value="running">Running</option>
              </select>
              <select
                name="role"
                defaultValue={roleFilter ?? ""}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              >
                <option value="">All roles</option>
                <option value="applicant">Applicant</option>
                <option value="bplo_personnel">BPLO Personnel</option>
                <option value="administrator">Administrator</option>
              </select>
              <input
                type="date"
                name="dateFrom"
                defaultValue={dateFrom ?? ""}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
              <div className="flex gap-2">
                <Button type="submit" size="sm" variant="secondary" className="flex-1">
                  Filter
                </Button>
                <Button href={`/dashboard/${role as RoleId}/ai`} size="sm" variant="ghost">
                  Reset
                </Button>
              </div>
            </form>
          </CardBody>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[44rem] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-5 py-3 font-semibold">Started</th>
                  <th className="px-5 py-3 font-semibold">User Role</th>
                  <th className="px-5 py-3 font-semibold">Provider / Model</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 font-semibold">Tools Used</th>
                  <th className="px-5 py-3 font-semibold">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.runs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-10 text-center text-slate-500">
                      No AI runs recorded yet.
                    </td>
                  </tr>
                ) : (
                  data.runs.map((run) => {
                    const meta = (run.execution_metadata ?? {}) as Record<string, unknown>;
                    const actorRole = run.actor?.role as keyof typeof DB_ROLE_LABELS | undefined;
                    return (
                      <tr key={run.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3 text-xs text-slate-600">{formatDateTime(run.started_at)}</td>
                        <td className="px-5 py-3 text-slate-700">
                          {actorRole ? DB_ROLE_LABELS[actorRole] : "Unknown"}
                        </td>
                        <td className="px-5 py-3 text-xs text-slate-700">
                          {run.provider} · <span className="font-mono">{run.model}</span>
                        </td>
                        <td className="px-5 py-3">
                          <Badge tone={RUN_STATUS_TONE[run.run_status]}>{run.run_status}</Badge>
                        </td>
                        <td className="px-5 py-3 text-slate-700">{run.tool_calls_count}</td>
                        <td className="px-5 py-3 text-xs text-slate-500">
                          {typeof meta.error_message === "string"
                            ? meta.error_message
                            : typeof meta.duration_ms === "number"
                              ? `${meta.duration_ms} ms`
                              : "—"}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </Card>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader title="Recent tool executions" />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <th className="px-4 py-2.5 font-semibold">Tool</th>
                    <th className="px-4 py-2.5 font-semibold">Status</th>
                    <th className="px-4 py-2.5 font-semibold">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.actions.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-4 py-8 text-center text-slate-500">
                        No tool executions recorded yet.
                      </td>
                    </tr>
                  ) : (
                    data.actions.map((act) => (
                      <tr key={act.id}>
                        <td className="px-4 py-2.5 font-mono text-xs text-slate-800">
                          {act.tool_name}
                          {act.error_message ? (
                            <p className="font-sans text-xs text-red-600">{act.error_message}</p>
                          ) : null}
                        </td>
                        <td className="px-4 py-2.5">
                          <Badge tone={ACTION_STATUS_TONE[act.execution_status]}>{act.execution_status}</Badge>
                        </td>
                        <td className="px-4 py-2.5 text-xs text-slate-500">{formatDateTime(act.created_at)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>

          <Card>
            <CardHeader title="Recent RAG retrievals" />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <th className="px-4 py-2.5 font-semibold">Chunks</th>
                    <th className="px-4 py-2.5 font-semibold">Top score</th>
                    <th className="px-4 py-2.5 font-semibold">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.retrievals.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-4 py-8 text-center text-slate-500">
                        No RAG retrievals recorded yet.
                      </td>
                    </tr>
                  ) : (
                    data.retrievals.map((ret) => {
                      const meta = (ret.retrieval_metadata ?? {}) as Record<string, unknown>;
                      const topScore =
                        typeof meta.top_similarity === "number" ? meta.top_similarity.toFixed(3) : "—";
                      return (
                        <tr key={ret.id}>
                          <td className="px-4 py-2.5 text-slate-700">{ret.retrieved_chunk_ids.length}</td>
                          <td className="px-4 py-2.5 font-mono text-xs text-slate-700">{topScore}</td>
                          <td className="px-4 py-2.5 text-xs text-slate-500">{formatDateTime(ret.created_at)}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
