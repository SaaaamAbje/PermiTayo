import "server-only";
import { createClient } from "@/lib/supabase/server";
import { extractPdfText, normalizeText } from "@/lib/verification/extraction";
import { ProviderError } from "@/lib/verification/providers/types";
import { getAiProviders } from "@/lib/ai/providers/gemini";
import type { EmbeddingProvider } from "@/lib/ai/providers/types";
import {
  DEFAULT_SIMILARITY_THRESHOLD,
  DEFAULT_TOP_K,
  KNOWLEDGE_BUCKET,
} from "./constants";
import { chunkDocument, type DocumentPageInput } from "./chunker";

export interface RetrievedKnowledgeChunk {
  chunk_id: string;
  knowledge_source_id: string;
  source_title: string;
  source_category: string;
  source_type: string;
  source_version: number;
  content_reference: string | null;
  chunk_index: number;
  content: string;
  page_number: number | null;
  section_heading: string | null;
  similarity: number;
}

export function formatPgVector(values: number[]): string {
  return `[${values.map((v) => (Number.isFinite(v) ? v.toFixed(6) : "0")).join(",")}]`;
}

export async function extractKnowledgePages(
  bytes: Uint8Array,
  mime: "application/pdf" | "text/plain" | "text/markdown",
): Promise<DocumentPageInput[]> {
  if (mime === "application/pdf") {
    const { pages } = await extractPdfText(bytes);
    return pages.filter((p) => p.text.trim().length > 0).map((p) => ({ page: p.page, text: p.text }));
  }
  const decoded = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  const text = normalizeText(decoded);
  return text ? [{ page: null, text }] : [];
}

/**
 * Processes a knowledge source: extracts text, chunks it, generates embeddings,
 * and saves chunks to Supabase. Transitions status to pending_approval on success
 * or processing_failed on error.
 */
export async function processKnowledgeSource(
  sourceId: string,
  customEmbedding?: EmbeddingProvider | null,
): Promise<{ ok: true; chunkCount: number } | { ok: false; error: string }> {
  const supabase = await createClient();

  const { error: startErr } = await supabase.rpc("start_knowledge_source_processing", {
    p_source_id: sourceId,
  });
  if (startErr) {
    return { ok: false, error: startErr.message || "Could not start processing." };
  }

  const fail = async (message: string) => {
    await supabase.rpc("fail_knowledge_source_processing", {
      p_source_id: sourceId,
      p_error: message,
    });
    return { ok: false as const, error: message };
  };

  try {
    const { data: source, error: loadErr } = await supabase
      .from("knowledge_sources")
      .select("id, source_type, storage_path, raw_content")
      .eq("id", sourceId)
      .maybeSingle();

    if (loadErr || !source) {
      return fail("Knowledge source could not be loaded.");
    }

    let pages: DocumentPageInput[] = [];
    let extractedPreview: string | null = null;

    if (source.storage_path) {
      const { data: blob, error: dlErr } = await supabase.storage
        .from(KNOWLEDGE_BUCKET)
        .download(source.storage_path);
      if (dlErr || !blob) {
        return fail("The uploaded file could not be downloaded from storage.");
      }
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const mime =
        source.source_type === "pdf"
          ? "application/pdf"
          : source.source_type === "markdown"
            ? "text/markdown"
            : "text/plain";
      pages = await extractKnowledgePages(bytes, mime);
      extractedPreview = pages
        .map((p) => (p.page ? `[Page ${p.page}]\n${p.text}` : p.text))
        .join("\n\n")
        .slice(0, 200000);
    } else if (source.raw_content && source.raw_content.trim()) {
      pages = [{ page: null, text: normalizeText(source.raw_content) }];
    } else {
      return fail("This source has no file or text content to process.");
    }

    const chunks = chunkDocument(pages);
    if (chunks.length === 0) {
      return fail("No readable text could be extracted from this source.");
    }

    const embedding = customEmbedding ?? getAiProviders().embedding;
    if (!embedding) {
      return fail("AI embedding provider is not configured (GEMINI_API_KEY is missing).");
    }

    const vectors = await embedding.embedBatch(
      chunks.map((c) => (c.sectionHeading ? `${c.sectionHeading}\n\n${c.content}` : c.content)),
      "RETRIEVAL_DOCUMENT",
    );

    const payload = chunks.map((c, idx) => ({
      chunk_index: c.chunkIndex,
      content: c.content,
      embedding: formatPgVector(vectors[idx]),
      page_number: c.pageNumber,
      section_heading: c.sectionHeading,
      metadata: c.metadata,
    }));

    const { data: count, error: saveErr } = await supabase.rpc("save_knowledge_source_chunks", {
      p_source_id: sourceId,
      p_chunks: payload,
      p_embedding_model: embedding.model,
      p_extracted_text: extractedPreview,
    });

    if (saveErr) {
      return fail(saveErr.message || "Failed to save processed chunks.");
    }

    return { ok: true, chunkCount: Number(count ?? chunks.length) };
  } catch (err) {
    if (err instanceof ProviderError) {
      return fail(err.message);
    }
    const msg = err instanceof Error ? err.message : "Unexpected processing error.";
    return fail(msg);
  }
}

/**
 * Semantic retrieval over published municipal knowledge chunks.
 * Runs under the authenticated user's session; match_knowledge_chunks() enforces
 * ks.status = 'published' in PostgreSQL.
 */
export async function searchPublishedKnowledge(
  query: string,
  options: {
    category?: string;
    threshold?: number;
    limit?: number;
    embeddingProvider?: EmbeddingProvider | null;
  } = {},
): Promise<{
  chunks: RetrievedKnowledgeChunk[];
  configured: boolean;
  error?: string;
}> {
  const trimmed = query.trim();
  if (!trimmed) return { chunks: [], configured: true };

  const provider = options.embeddingProvider ?? getAiProviders().embedding;
  if (!provider) {
    return {
      chunks: [],
      configured: false,
      error: "Knowledge search embedding provider is not configured.",
    };
  }

  try {
    const vector = await provider.embed(trimmed, "RETRIEVAL_QUERY");
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("match_knowledge_chunks", {
      p_query_embedding: formatPgVector(vector),
      p_match_threshold: options.threshold ?? DEFAULT_SIMILARITY_THRESHOLD,
      p_match_count: options.limit ?? DEFAULT_TOP_K,
      p_category: options.category || null,
    });

    if (error) {
      return { chunks: [], configured: true, error: "Knowledge base search failed." };
    }

    return {
      chunks: (data ?? []) as RetrievedKnowledgeChunk[],
      configured: true,
    };
  } catch (err) {
    if (err instanceof ProviderError) {
      return { chunks: [], configured: true, error: err.message };
    }
    return { chunks: [], configured: true, error: "Knowledge base search encountered an error." };
  }
}
