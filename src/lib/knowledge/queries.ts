import "server-only";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth/dal";
import { isUuid } from "@/lib/business/queries";
import type { KnowledgeCategory, KnowledgeStatus } from "./constants";

export const KNOWLEDGE_PAGE_SIZE = 15;

export interface KnowledgeFilters {
  q?: string;
  category?: KnowledgeCategory;
  status?: KnowledgeStatus;
  page: number;
}

export async function listKnowledgeSources({ q, category, status, page }: KnowledgeFilters) {
  await requireRole("admin");
  const supabase = await createClient();
  const from = (page - 1) * KNOWLEDGE_PAGE_SIZE;

  let query = supabase
    .from("knowledge_sources")
    .select(
      "id, title, description, source_type, category, source_filename, content_reference, version, status, chunk_count, embedding_model, processing_error, created_at, updated_at, published_at, creator:profiles!knowledge_sources_created_by_fkey(full_name), approver:profiles!knowledge_sources_approved_by_fkey(full_name)",
      { count: "exact" },
    )
    .order("updated_at", { ascending: false })
    .range(from, from + KNOWLEDGE_PAGE_SIZE - 1);

  if (q) query = query.or(`title.ilike.%${q}%,description.ilike.%${q}%,content_reference.ilike.%${q}%`);
  if (category) query = query.eq("category", category);
  if (status) query = query.eq("status", status);

  const { data, count, error } = await query;
  if (error) throw new Error("Could not load knowledge sources.");
  return { rows: data ?? [], total: count ?? 0 };
}

export async function getKnowledgeSourceDetail(id: string) {
  await requireRole("admin");
  if (!isUuid(id)) return null;
  const supabase = await createClient();

  const [sourceRes, chunksRes, versionsRes] = await Promise.all([
    supabase
      .from("knowledge_sources")
      .select(
        "*, creator:profiles!knowledge_sources_created_by_fkey(full_name), approver:profiles!knowledge_sources_approved_by_fkey(full_name)",
      )
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("knowledge_chunks")
      .select("id, chunk_index, content, page_number, section_heading, metadata, created_at")
      .eq("knowledge_source_id", id)
      .order("chunk_index", { ascending: true })
      .limit(50),
    supabase
      .from("knowledge_source_versions")
      .select("id, version, title, status, chunk_count, change_summary, created_at")
      .eq("knowledge_source_id", id)
      .order("version", { ascending: false }),
  ]);

  if (sourceRes.error) throw new Error("Could not load knowledge source.");
  if (!sourceRes.data) return null;

  return {
    source: sourceRes.data,
    chunks: chunksRes.data ?? [],
    versions: versionsRes.data ?? [],
  };
}

export async function getKnowledgeStats() {
  await requireRole("admin");
  const supabase = await createClient();
  const head = { count: "exact", head: true } as const;

  const [total, published, pending, draft, failed] = await Promise.all([
    supabase.from("knowledge_sources").select("id", head),
    supabase.from("knowledge_sources").select("id", head).eq("status", "published"),
    supabase.from("knowledge_sources").select("id", head).eq("status", "pending_approval"),
    supabase.from("knowledge_sources").select("id", head).eq("status", "draft"),
    supabase.from("knowledge_sources").select("id", head).eq("status", "processing_failed"),
  ]);

  return {
    total: total.count ?? 0,
    published: published.count ?? 0,
    pending: pending.count ?? 0,
    draft: draft.count ?? 0,
    failed: failed.count ?? 0,
  };
}
