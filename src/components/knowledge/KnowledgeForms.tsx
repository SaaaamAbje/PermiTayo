"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Archive, CheckCircle2, Cpu, FileUp, Plus, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import {
  createKnowledgeSourceAction,
  updateKnowledgeSourceAction,
  processKnowledgeSourceAction,
  publishKnowledgeSourceAction,
  archiveKnowledgeSourceAction,
} from "@/lib/knowledge/actions";
import {
  KNOWLEDGE_CATEGORIES,
  KNOWLEDGE_SOURCE_TYPES,
  type KnowledgeStatus,
} from "@/lib/knowledge/constants";

export function CreateKnowledgeForm() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"article" | "file">("article");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    const formData = new FormData(e.currentTarget);
    const formEl = e.currentTarget;

    startTransition(async () => {
      const res = await createKnowledgeSourceAction(formData);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setMessage(res.message ?? "Knowledge source created.");
      formEl.reset();
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader
        title="Add knowledge source"
        description="Upload an official document (.pdf, .txt, .md) or author a municipal knowledge article. New sources start as drafts."
        action={
          <Button size="sm" variant={open ? "secondary" : "primary"} onClick={() => setOpen((v) => !v)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            {open ? "Close form" : "New source"}
          </Button>
        }
      />
      {message ? (
        <CardBody className="border-b border-slate-100 bg-emerald-50 text-sm text-emerald-900">
          {message}
        </CardBody>
      ) : null}
      {open ? (
        <CardBody>
          <div className="mb-4 flex gap-2">
            <Button
              size="sm"
              variant={mode === "article" ? "primary" : "secondary"}
              onClick={() => setMode("article")}
            >
              Manual article
            </Button>
            <Button
              size="sm"
              variant={mode === "file" ? "primary" : "secondary"}
              onClick={() => setMode("file")}
            >
              <FileUp className="h-4 w-4" aria-hidden="true" />
              Upload document
            </Button>
          </div>

          <form onSubmit={onSubmit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="kb-title" className="block text-sm font-medium text-slate-700">
                  Title *
                </label>
                <input
                  id="kb-title"
                  name="title"
                  required
                  minLength={3}
                  maxLength={200}
                  placeholder="e.g., Rosario BPLO Citizen's Charter 2026"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-brand-600 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="kb-category" className="block text-sm font-medium text-slate-700">
                  Category *
                </label>
                <select
                  id="kb-category"
                  name="category"
                  defaultValue="business_permits"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-brand-600 focus:outline-none"
                >
                  {KNOWLEDGE_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="kb-type" className="block text-sm font-medium text-slate-700">
                  Source type *
                </label>
                <select
                  id="kb-type"
                  name="sourceType"
                  defaultValue={mode === "file" ? "pdf" : "article"}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-brand-600 focus:outline-none"
                >
                  {KNOWLEDGE_SOURCE_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="kb-ref" className="block text-sm font-medium text-slate-700">
                  Reference / Origin
                </label>
                <input
                  id="kb-ref"
                  name="contentReference"
                  maxLength={500}
                  placeholder="e.g., Municipal Ordinance No. 2025-04"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-brand-600 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="kb-desc" className="block text-sm font-medium text-slate-700">
                Description
              </label>
              <input
                id="kb-desc"
                name="description"
                maxLength={2000}
                placeholder="Brief summary of what this source covers."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-brand-600 focus:outline-none"
              />
            </div>

            {mode === "file" ? (
              <div>
                <label htmlFor="kb-file" className="block text-sm font-medium text-slate-700">
                  File (.pdf, .txt, .md, max 10 MB) *
                </label>
                <input
                  id="kb-file"
                  name="file"
                  type="file"
                  required
                  accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
                  className="mt-1 block w-full text-sm text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-brand-700 hover:file:bg-brand-100"
                />
              </div>
            ) : (
              <div>
                <label htmlFor="kb-content" className="block text-sm font-medium text-slate-700">
                  Article content (Markdown supported) *
                </label>
                <textarea
                  id="kb-content"
                  name="rawContent"
                  required
                  rows={8}
                  placeholder="# Heading&#10;&#10;Write verified municipal permit guidance here..."
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-brand-600 focus:outline-none"
                />
              </div>
            )}

            {error ? <p className="text-sm font-medium text-red-700">{error}</p> : null}

            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? "Saving..." : "Save as draft"}
              </Button>
            </div>
          </form>
        </CardBody>
      ) : null}
    </Card>
  );
}

export function KnowledgeSourceActions({
  sourceId,
  status,
  chunkCount,
}: {
  sourceId: string;
  status: KnowledgeStatus;
  chunkCount: number;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function run(fn: () => Promise<{ ok: boolean; error?: string; message?: string }>) {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const res = await fn();
      if (!res.ok) {
        setError(res.error ?? "Action failed.");
      } else {
        setMessage(res.message ?? "Updated.");
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="secondary"
          disabled={pending || status === "processing"}
          onClick={() => run(() => processKnowledgeSourceAction(sourceId))}
        >
          <Cpu className="h-4 w-4" aria-hidden="true" />
          {pending ? "Working..." : chunkCount > 0 ? "Reprocess & embed" : "Process & embed"}
        </Button>

        {status !== "published" && chunkCount > 0 ? (
          <Button
            size="sm"
            variant="primary"
            disabled={pending}
            onClick={() => run(() => publishKnowledgeSourceAction(sourceId))}
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            Approve & publish
          </Button>
        ) : null}

        {status !== "archived" ? (
          <Button
            size="sm"
            variant="danger"
            disabled={pending}
            onClick={() => run(() => archiveKnowledgeSourceAction(sourceId))}
          >
            <Archive className="h-4 w-4" aria-hidden="true" />
            Archive
          </Button>
        ) : null}
      </div>

      {error ? <p className="text-sm font-medium text-red-700">{error}</p> : null}
      {message ? <p className="text-sm font-medium text-emerald-700">{message}</p> : null}
    </div>
  );
}

export function EditKnowledgeForm({
  source,
}: {
  source: {
    id: string;
    title: string;
    description: string | null;
    category: string;
    content_reference: string | null;
    raw_content: string | null;
    source_filename: string | null;
  };
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    const formData = new FormData(e.currentTarget);

    startTransition(async () => {
      const res = await updateKnowledgeSourceAction(formData);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setMessage(res.message ?? "Updated.");
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader
        title="Edit or replace source"
        description="Updating content or uploading a replacement file resets the source to Draft so it can be reprocessed and re-approved."
      />
      <CardBody>
        <form onSubmit={onSubmit} className="space-y-4">
          <input type="hidden" name="sourceId" value={source.id} />

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="edit-title" className="block text-sm font-medium text-slate-700">
                Title *
              </label>
              <input
                id="edit-title"
                name="title"
                required
                defaultValue={source.title}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-brand-600 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="edit-category" className="block text-sm font-medium text-slate-700">
                Category *
              </label>
              <select
                id="edit-category"
                name="category"
                defaultValue={source.category}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-brand-600 focus:outline-none"
              >
                {KNOWLEDGE_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="edit-ref" className="block text-sm font-medium text-slate-700">
                Reference / Origin
              </label>
              <input
                id="edit-ref"
                name="contentReference"
                defaultValue={source.content_reference ?? ""}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-brand-600 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="edit-summary" className="block text-sm font-medium text-slate-700">
                Change summary
              </label>
              <input
                id="edit-summary"
                name="changeSummary"
                placeholder="Reason for update or new version"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-brand-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="edit-desc" className="block text-sm font-medium text-slate-700">
              Description
            </label>
            <input
              id="edit-desc"
              name="description"
              defaultValue={source.description ?? ""}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-brand-600 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="edit-file" className="block text-sm font-medium text-slate-700">
              Replace file (optional, .pdf/.txt/.md)
            </label>
            <input
              id="edit-file"
              name="file"
              type="file"
              accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
              className="mt-1 block w-full text-sm text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-slate-700"
            />
            {source.source_filename ? (
              <p className="mt-1 text-xs text-slate-500">Current file: {source.source_filename}</p>
            ) : null}
          </div>

          {source.raw_content !== null ? (
            <div>
              <label htmlFor="edit-content" className="block text-sm font-medium text-slate-700">
                Article content
              </label>
              <textarea
                id="edit-content"
                name="rawContent"
                rows={7}
                defaultValue={source.raw_content}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-brand-600 focus:outline-none"
              />
            </div>
          ) : null}

          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" name="bumpVersion" value="true" className="rounded border-slate-300" />
            Increment version number and record previous version in history
          </label>

          {error ? <p className="text-sm font-medium text-red-700">{error}</p> : null}
          {message ? <p className="text-sm font-medium text-emerald-700">{message}</p> : null}

          <div className="flex justify-end">
            <Button type="submit" disabled={pending}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              {pending ? "Saving..." : "Save changes"}
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}
