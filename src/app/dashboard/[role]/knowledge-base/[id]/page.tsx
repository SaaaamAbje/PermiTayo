import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireRole } from "@/lib/auth/dal";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { formatDateTime } from "@/lib/format";
import {
  KNOWLEDGE_CATEGORY_LABELS,
  KNOWLEDGE_STATUS_META,
  KNOWLEDGE_TYPE_LABELS,
  type KnowledgeCategory,
  type KnowledgeSourceType,
  type KnowledgeStatus,
} from "@/lib/knowledge/constants";
import { getKnowledgeSourceDetail } from "@/lib/knowledge/queries";
import { EditKnowledgeForm, KnowledgeSourceActions } from "@/components/knowledge/KnowledgeForms";

export default async function KnowledgeSourceDetailPage({
  params,
}: PageProps<"/dashboard/[role]/knowledge-base/[id]">) {
  const { role, id } = await params;
  if (role !== "admin") notFound();
  await requireRole("admin");

  const detail = await getKnowledgeSourceDetail(id);
  if (!detail) notFound();

  const { source, chunks, versions } = detail;
  const statusMeta = KNOWLEDGE_STATUS_META[source.status as KnowledgeStatus] ?? KNOWLEDGE_STATUS_META.draft;

  return (
    <>
      <title>{`${source.title} | Knowledge Base | Permitayo`}</title>
      <div className="mb-4">
        <Button href="/dashboard/admin/knowledge-base" variant="ghost" size="sm">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Knowledge Base
        </Button>
      </div>

      <PageHeader
        title={source.title}
        description={source.description ?? "Municipal knowledge source details and chunk processing."}
      />

      <div className="space-y-6">
        <Card>
          <CardHeader
            title="Source status & workflow"
            description="Process the source into chunks and embeddings, then approve & publish to make it available to applicants."
            action={<Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>}
          />
          <CardBody className="space-y-4">
            <dl className="grid gap-4 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-slate-500">Category</dt>
                <dd className="font-medium text-slate-900">
                  {KNOWLEDGE_CATEGORY_LABELS[source.category as KnowledgeCategory] ?? source.category}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Source type</dt>
                <dd className="font-medium text-slate-900">
                  {KNOWLEDGE_TYPE_LABELS[source.source_type as KnowledgeSourceType] ?? source.source_type}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Version</dt>
                <dd className="font-medium text-slate-900">v{source.version}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Chunks indexed</dt>
                <dd className="font-medium text-slate-900">{source.chunk_count}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Embedding model</dt>
                <dd className="font-medium text-slate-900">{source.embedding_model ?? "Not embedded yet"}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Published at</dt>
                <dd className="font-medium text-slate-900">
                  {source.published_at ? formatDateTime(source.published_at) : "Not published"}
                </dd>
              </div>
            </dl>

            {source.processing_error ? (
              <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                <strong>Processing error:</strong> {source.processing_error}
              </div>
            ) : null}

            <KnowledgeSourceActions
              sourceId={source.id}
              status={source.status as KnowledgeStatus}
              chunkCount={source.chunk_count}
            />
          </CardBody>
        </Card>

        <EditKnowledgeForm source={source} />

        <Card>
          <CardHeader
            title={`Processed chunks (${chunks.length})`}
            description="Passages extracted from this source and indexed for semantic retrieval."
          />
          {chunks.length === 0 ? (
            <CardBody>
              <p className="text-sm text-slate-500">
                No chunks have been generated yet. Click &ldquo;Process &amp; embed&rdquo; above.
              </p>
            </CardBody>
          ) : (
            <ul className="divide-y divide-slate-100">
              {chunks.map((chunk) => (
                <li key={chunk.id} className="px-5 py-4 text-sm">
                  <div className="mb-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <Badge tone="neutral">Chunk #{chunk.chunk_index + 1}</Badge>
                    {chunk.page_number ? <Badge tone="neutral">Page {chunk.page_number}</Badge> : null}
                    {chunk.section_heading ? (
                      <span className="font-semibold text-slate-700">{chunk.section_heading}</span>
                    ) : null}
                  </div>
                  <p className="whitespace-pre-wrap text-slate-700">{chunk.content}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader title="Version history" />
          {versions.length === 0 ? (
            <CardBody>
              <p className="text-sm text-slate-500">No historical version snapshots yet.</p>
            </CardBody>
          ) : (
            <ul className="divide-y divide-slate-100">
              {versions.map((v) => (
                <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
                  <div>
                    <span className="font-semibold text-slate-900">v{v.version}</span> · {v.title}
                    {v.change_summary ? (
                      <span className="text-slate-500"> — {v.change_summary}</span>
                    ) : null}
                  </div>
                  <div className="text-xs text-slate-500">
                    {v.chunk_count} chunks · {formatDateTime(v.created_at)}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
