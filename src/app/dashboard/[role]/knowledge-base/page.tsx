import Link from "next/link";
import { notFound } from "next/navigation";
import { BookOpen, CheckCircle2, Clock, FileWarning, FileText } from "lucide-react";
import { requireRole } from "@/lib/auth/dal";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatCard } from "@/components/ui/StatCard";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Pagination } from "@/components/ui/Pagination";
import { formatDateTime } from "@/lib/format";
import {
  KNOWLEDGE_CATEGORIES,
  KNOWLEDGE_CATEGORY_LABELS,
  KNOWLEDGE_STATUSES,
  KNOWLEDGE_STATUS_META,
  KNOWLEDGE_TYPE_LABELS,
  type KnowledgeCategory,
  type KnowledgeSourceType,
  type KnowledgeStatus,
} from "@/lib/knowledge/constants";
import { knowledgeSearchSchema } from "@/lib/knowledge/schemas";
import { getKnowledgeStats, KNOWLEDGE_PAGE_SIZE, listKnowledgeSources } from "@/lib/knowledge/queries";
import { CreateKnowledgeForm } from "@/components/knowledge/KnowledgeForms";

export default async function AdminKnowledgeBasePage({
  params,
  searchParams,
}: PageProps<"/dashboard/[role]/knowledge-base">) {
  const { role } = await params;
  if (role !== "admin") notFound();
  await requireRole("admin");

  const sp = await searchParams;
  const parsed = knowledgeSearchSchema.safeParse({
    q: typeof sp.q === "string" ? sp.q : undefined,
    category: typeof sp.category === "string" && sp.category ? sp.category : undefined,
    status: typeof sp.status === "string" && sp.status ? sp.status : undefined,
    page: typeof sp.page === "string" ? sp.page : 1,
  });

  const filters = parsed.success ? parsed.data : { page: 1 };
  const [stats, list] = await Promise.all([
    getKnowledgeStats(),
    listKnowledgeSources({
      q: filters.q,
      category: filters.category as KnowledgeCategory | undefined,
      status: filters.status as KnowledgeStatus | undefined,
      page: filters.page,
    }),
  ]);

  const totalPages = Math.max(1, Math.ceil(list.total / KNOWLEDGE_PAGE_SIZE));

  return (
    <>
      <title>Knowledge Base | Permitayo</title>
      <PageHeader
        title="Municipal Knowledge Base"
        description="Manage approved municipal documents, FAQs, and Citizen's Charter articles used for grounded AI answers."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard label="Total sources" value={String(stats.total)} icon={BookOpen} />
        <StatCard label="Published" value={String(stats.published)} icon={CheckCircle2} accent="green" />
        <StatCard label="Pending approval" value={String(stats.pending)} icon={Clock} accent="gold" />
        <StatCard label="Drafts" value={String(stats.draft)} icon={FileText} accent="slate" />
        <StatCard label="Processing failed" value={String(stats.failed)} icon={FileWarning} accent="red" />
      </div>

      <div className="mt-6 space-y-6">
        <CreateKnowledgeForm />

        <Card>
          <CardHeader
            title="Knowledge sources"
            description="Only Published sources are searchable by the applicant AI assistant."
          />
          <CardBody className="border-b border-slate-100">
            <form method="GET" className="grid gap-3 sm:grid-cols-4">
              <input
                type="search"
                name="q"
                defaultValue={filters.q ?? ""}
                placeholder="Search title or reference..."
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-brand-600 focus:outline-none"
              />
              <select
                name="category"
                defaultValue={filters.category ?? ""}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-brand-600 focus:outline-none"
              >
                <option value="">All categories</option>
                {KNOWLEDGE_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
              <select
                name="status"
                defaultValue={filters.status ?? ""}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-brand-600 focus:outline-none"
              >
                <option value="">All statuses</option>
                {KNOWLEDGE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {KNOWLEDGE_STATUS_META[s].label}
                  </option>
                ))}
              </select>
              <div className="flex gap-2">
                <Button type="submit" size="sm" variant="secondary" className="flex-1">
                  Filter
                </Button>
                <Button href="/dashboard/admin/knowledge-base" size="sm" variant="ghost">
                  Reset
                </Button>
              </div>
            </form>
          </CardBody>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[44rem] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-5 py-3 font-semibold">Title</th>
                  <th className="px-5 py-3 font-semibold">Category</th>
                  <th className="px-5 py-3 font-semibold">Type</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 font-semibold">Chunks</th>
                  <th className="px-5 py-3 font-semibold">Version</th>
                  <th className="px-5 py-3 font-semibold">Updated</th>
                  <th className="px-5 py-3 font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.rows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-5 py-10 text-center text-slate-500">
                      No knowledge sources match your filter.
                    </td>
                  </tr>
                ) : (
                  list.rows.map((row) => {
                    const statusMeta =
                      KNOWLEDGE_STATUS_META[row.status as KnowledgeStatus] ?? KNOWLEDGE_STATUS_META.draft;
                    return (
                      <tr key={row.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3.5">
                          <Link
                            href={`/dashboard/admin/knowledge-base/${row.id}`}
                            className="font-semibold text-brand-800 hover:underline"
                          >
                            {row.title}
                          </Link>
                          {row.content_reference ? (
                            <p className="text-xs text-slate-500">{row.content_reference}</p>
                          ) : null}
                        </td>
                        <td className="px-5 py-3.5 text-slate-700">
                          {KNOWLEDGE_CATEGORY_LABELS[row.category as KnowledgeCategory] ?? row.category}
                        </td>
                        <td className="px-5 py-3.5 text-slate-600">
                          {KNOWLEDGE_TYPE_LABELS[row.source_type as KnowledgeSourceType] ?? row.source_type}
                        </td>
                        <td className="px-5 py-3.5">
                          <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                        </td>
                        <td className="px-5 py-3.5 text-slate-700">{row.chunk_count}</td>
                        <td className="px-5 py-3.5 text-slate-600">v{row.version}</td>
                        <td className="px-5 py-3.5 text-xs text-slate-500">{formatDateTime(row.updated_at)}</td>
                        <td className="px-5 py-3.5">
                          <Button href={`/dashboard/admin/knowledge-base/${row.id}`} size="sm" variant="ghost">
                            Manage
                          </Button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {totalPages > 1 ? (
            <CardBody className="border-t border-slate-100">
              <Pagination
                base="/dashboard/admin/knowledge-base"
                params={{
                  q: filters.q,
                  category: filters.category,
                  status: filters.status,
                }}
                page={filters.page}
                size={KNOWLEDGE_PAGE_SIZE}
                total={list.total}
              />
            </CardBody>
          ) : null}
        </Card>
      </div>
    </>
  );
}
