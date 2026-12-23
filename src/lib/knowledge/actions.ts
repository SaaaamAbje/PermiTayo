"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { KNOWLEDGE_BUCKET } from "./constants";
import {
  detectKnowledgeFileType,
  knowledgeSourceCreateSchema,
  knowledgeSourceUpdateSchema,
} from "./schemas";
import { processKnowledgeSource } from "./service";

type ActionResult = { ok: true; sourceId?: string; message?: string } | { ok: false; error: string };

async function adminOnly() {
  const user = await getCurrentUser();
  return Boolean(user && user.status === "active" && user.dbRole === "administrator");
}

function refreshKnowledge(sourceId?: string) {
  revalidatePath("/dashboard/admin/knowledge-base");
  if (sourceId) revalidatePath(`/dashboard/admin/knowledge-base/${sourceId}`);
  revalidatePath("/dashboard/admin/ai");
}

export async function createKnowledgeSourceAction(formData: FormData): Promise<ActionResult> {
  if (!(await adminOnly())) return { ok: false, error: "Only administrators can manage the knowledge base." };

  const rawFile = formData.get("file");
  const hasFile = rawFile instanceof File && rawFile.size > 0;

  const parsed = knowledgeSourceCreateSchema.safeParse({
    title: formData.get("title"),
    description: formData.get("description") ?? "",
    sourceType: formData.get("sourceType"),
    category: formData.get("category"),
    contentReference: formData.get("contentReference") ?? "",
    rawContent: formData.get("rawContent") ?? "",
  });

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid knowledge source fields." };
  }

  const data = parsed.data;
  if (!hasFile && !data.rawContent.trim()) {
    return { ok: false, error: "Provide either an uploaded file or article text content." };
  }

  const supabase = await createClient();
  let sourceFilename: string | null = null;
  let storagePath: string | null = null;
  let finalSourceType = data.sourceType;

  if (hasFile) {
    const bytes = new Uint8Array(await rawFile.arrayBuffer());
    const detected = detectKnowledgeFileType(bytes, rawFile.name);
    if (!detected.ok) return { ok: false, error: detected.error };

    sourceFilename = rawFile.name.slice(0, 255);
    const ext = detected.sourceType === "pdf" ? "pdf" : detected.sourceType === "markdown" ? "md" : "txt";
    storagePath = `sources/${randomUUID()}.${ext}`;
    if (["pdf", "txt", "markdown"].includes(finalSourceType)) {
      finalSourceType = detected.sourceType;
    }

    const { error: uploadErr } = await supabase.storage
      .from(KNOWLEDGE_BUCKET)
      .upload(storagePath, bytes, { contentType: detected.mime, upsert: false });

    if (uploadErr) {
      return { ok: false, error: "Could not upload the file to knowledge storage." };
    }
  }

  const { data: sourceId, error } = await supabase.rpc("create_knowledge_source", {
    p_title: data.title,
    p_description: data.description,
    p_source_type: finalSourceType,
    p_category: data.category,
    p_source_filename: sourceFilename,
    p_storage_path: storagePath,
    p_content_reference: data.contentReference,
    p_raw_content: hasFile ? null : data.rawContent,
  });

  if (error || !sourceId) {
    return { ok: false, error: error?.message || "Could not create knowledge source." };
  }

  refreshKnowledge(sourceId);
  return { ok: true, sourceId, message: "Knowledge source created as draft." };
}

export async function updateKnowledgeSourceAction(formData: FormData): Promise<ActionResult> {
  if (!(await adminOnly())) return { ok: false, error: "Only administrators can update knowledge sources." };

  const rawFile = formData.get("file");
  const hasFile = rawFile instanceof File && rawFile.size > 0;

  const parsed = knowledgeSourceUpdateSchema.safeParse({
    sourceId: formData.get("sourceId"),
    title: formData.get("title"),
    description: formData.get("description") ?? "",
    category: formData.get("category"),
    contentReference: formData.get("contentReference") ?? "",
    rawContent: formData.get("rawContent") ?? undefined,
    bumpVersion: formData.get("bumpVersion") === "true",
    changeSummary: formData.get("changeSummary") ?? "",
  });

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid update fields." };
  }

  const data = parsed.data;
  const supabase = await createClient();
  let sourceFilename: string | null = null;
  let storagePath: string | null = null;

  if (hasFile) {
    const bytes = new Uint8Array(await rawFile.arrayBuffer());
    const detected = detectKnowledgeFileType(bytes, rawFile.name);
    if (!detected.ok) return { ok: false, error: detected.error };

    sourceFilename = rawFile.name.slice(0, 255);
    const ext = detected.sourceType === "pdf" ? "pdf" : detected.sourceType === "markdown" ? "md" : "txt";
    storagePath = `sources/${randomUUID()}.${ext}`;

    const { error: uploadErr } = await supabase.storage
      .from(KNOWLEDGE_BUCKET)
      .upload(storagePath, bytes, { contentType: detected.mime, upsert: false });

    if (uploadErr) {
      return { ok: false, error: "Could not upload the replacement file." };
    }
  }

  const { error } = await supabase.rpc("update_knowledge_source", {
    p_source_id: data.sourceId,
    p_title: data.title,
    p_description: data.description,
    p_category: data.category,
    p_content_reference: data.contentReference,
    p_raw_content: data.rawContent,
    p_source_filename: sourceFilename,
    p_storage_path: storagePath,
    p_bump_version: data.bumpVersion || hasFile,
    p_change_summary: data.changeSummary || (hasFile ? "Replaced source document" : "Updated source details"),
  });

  if (error) {
    return { ok: false, error: error.message || "Could not update knowledge source." };
  }

  refreshKnowledge(data.sourceId);
  return { ok: true, sourceId: data.sourceId, message: "Knowledge source updated." };
}

export async function processKnowledgeSourceAction(sourceId: string): Promise<ActionResult> {
  if (!(await adminOnly())) return { ok: false, error: "Only administrators can process knowledge sources." };
  const result = await processKnowledgeSource(sourceId);
  refreshKnowledge(sourceId);
  if (!result.ok) return result;
  return {
    ok: true,
    sourceId,
    message: `Processed into ${result.chunkCount} searchable chunks. Ready for approval.`,
  };
}

export async function publishKnowledgeSourceAction(sourceId: string): Promise<ActionResult> {
  if (!(await adminOnly())) return { ok: false, error: "Only administrators can publish knowledge sources." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("publish_knowledge_source", { p_source_id: sourceId });
  if (error) return { ok: false, error: error.message || "Could not publish knowledge source." };
  refreshKnowledge(sourceId);
  return { ok: true, sourceId, message: "Knowledge source published." };
}

export async function archiveKnowledgeSourceAction(sourceId: string): Promise<ActionResult> {
  if (!(await adminOnly())) return { ok: false, error: "Only administrators can archive knowledge sources." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("archive_knowledge_source", { p_source_id: sourceId });
  if (error) return { ok: false, error: error.message || "Could not archive knowledge source." };
  refreshKnowledge(sourceId);
  return { ok: true, sourceId, message: "Knowledge source archived." };
}
