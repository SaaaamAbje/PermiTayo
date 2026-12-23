import { z } from "zod";
import type { CurrentUser } from "@/lib/auth/dal";
import type { EmbeddingProvider, ToolDeclaration } from "@/lib/ai/providers/types";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { KNOWLEDGE_CATEGORIES } from "@/lib/knowledge/constants";
import { searchPublishedKnowledge, type RetrievedKnowledgeChunk } from "@/lib/knowledge/service";
import { runVerificationAttempt } from "@/lib/verification/service";

export interface ToolContext {
  user: CurrentUser;
  supabase: SupabaseClient<Database>;
  embeddingProvider?: EmbeddingProvider | null;
  retrievedChunks: RetrievedKnowledgeChunk[];
}

export interface ToolDefinition<TInput extends z.ZodTypeAny = z.ZodTypeAny> {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  inputSchema: TInput;
  execute: (input: z.infer<TInput>, ctx: ToolContext) => Promise<Record<string, unknown>>;
}

const categoryValues = KNOWLEDGE_CATEGORIES.map((c) => c.value) as [string, ...string[]];

const emptySchema = z.object({}).strict();
const applicationSelectorSchema = z.object({
  application_id: z.string().uuid().optional(),
  reference_number: z.string().trim().max(40).optional(),
});

async function resolveOwnedApplication(
  ctx: ToolContext,
  input: { application_id?: string; reference_number?: string },
) {
  let query = ctx.supabase
    .from("permit_applications")
    .select(
      "id, reference_number, application_status, business_name, business_address, nature_of_business, business_category, permit_type_id, submitted_at, cancelled_at, created_at, updated_at, permit_types(name, application_code)",
    )
    .eq("applicant_id", ctx.user.id);

  if (input.application_id) {
    query = query.eq("id", input.application_id);
  } else if (input.reference_number) {
    query = query.eq("reference_number", input.reference_number.toUpperCase());
  } else {
    query = query.order("updated_at", { ascending: false }).limit(1);
  }

  const { data, error } = await query.maybeSingle();
  if (error) return { error: "Could not load your application." };
  if (!data) return { error: "No matching permit application was found in your account." };
  return { application: data };
}

export const getMyBusinessesTool: ToolDefinition<typeof emptySchema> = {
  name: "get_my_businesses",
  description: "Retrieve the authenticated applicant's registered business profiles.",
  parameters: { type: "OBJECT", properties: {} },
  inputSchema: emptySchema,
  async execute(_input, ctx) {
    const { data, error } = await ctx.supabase
      .from("business_establishments")
      .select(
        "id, business_reference_number, registered_business_name, trade_name, business_type, ownership_type, business_category, barangay, municipality, province, establishment_status, record_status, created_at",
      )
      .eq("owner_id", ctx.user.id)
      .order("created_at", { ascending: false });

    if (error) return { ok: false, error: "Could not load your business profiles." };
    return {
      ok: true,
      count: data?.length ?? 0,
      businesses: data ?? [],
    };
  },
};

const getMyApplicationsInputSchema = z.object({
  status: z.enum(["draft", "submitted", "cancelled"]).optional(),
});

export const getMyApplicationsTool: ToolDefinition<typeof getMyApplicationsInputSchema> = {
  name: "get_my_applications",
  description: "Retrieve the authenticated applicant's permit applications and their current statuses.",
  parameters: {
    type: "OBJECT",
    properties: {
      status: {
        type: "STRING",
        enum: ["draft", "submitted", "cancelled"],
        description: "Optional filter by application status.",
      },
    },
  },
  inputSchema: getMyApplicationsInputSchema,
  async execute(input, ctx) {
    let query = ctx.supabase
      .from("permit_applications")
      .select(
        "id, reference_number, application_status, business_name, submitted_at, created_at, updated_at, permit_types(name, application_code)",
      )
      .eq("applicant_id", ctx.user.id)
      .order("updated_at", { ascending: false })
      .limit(20);

    if (input.status) query = query.eq("application_status", input.status);

    const { data, error } = await query;
    if (error) return { ok: false, error: "Could not load your applications." };

    return {
      ok: true,
      count: data?.length ?? 0,
      applications: (data ?? []).map((a) => ({
        id: a.id,
        reference_number: a.reference_number,
        permit_type: a.permit_types?.name ?? null,
        business_name: a.business_name,
        application_status: a.application_status,
        submitted_at: a.submitted_at,
        updated_at: a.updated_at,
      })),
    };
  },
};

export const getApplicationStatusTool: ToolDefinition<typeof applicationSelectorSchema> = {
  name: "get_application_status",
  description:
    "Retrieve the detailed status and timeline of a specific permit application owned by the authenticated applicant.",
  parameters: {
    type: "OBJECT",
    properties: {
      application_id: { type: "STRING", description: "UUID of the application." },
      reference_number: { type: "STRING", description: "Reference number, e.g. PTY-2026-000001." },
    },
  },
  inputSchema: applicationSelectorSchema,
  async execute(input, ctx) {
    const resolved = await resolveOwnedApplication(ctx, input);
    if ("error" in resolved) return { ok: false, error: resolved.error };
    const app = resolved.application;

    const { data: history } = await ctx.supabase
      .from("application_status_history")
      .select("from_status, to_status, remarks, created_at")
      .eq("application_id", app.id)
      .order("created_at", { ascending: true });

    return {
      ok: true,
      application: {
        id: app.id,
        reference_number: app.reference_number,
        permit_type: app.permit_types?.name ?? null,
        business_name: app.business_name,
        application_status: app.application_status,
        submitted_at: app.submitted_at,
        cancelled_at: app.cancelled_at,
        updated_at: app.updated_at,
      },
      timeline: history ?? [],
    };
  },
};

export const getMissingRequirementsTool: ToolDefinition<typeof applicationSelectorSchema> = {
  name: "get_missing_requirements",
  description:
    "Retrieve configured permit requirements and document submission statuses for an applicant's application.",
  parameters: {
    type: "OBJECT",
    properties: {
      application_id: { type: "STRING", description: "UUID of the application." },
      reference_number: { type: "STRING", description: "Reference number, e.g. PTY-2026-000001." },
    },
  },
  inputSchema: applicationSelectorSchema,
  async execute(input, ctx) {
    const resolved = await resolveOwnedApplication(ctx, input);
    if ("error" in resolved) return { ok: false, error: resolved.error };
    const app = resolved.application;

    const [reqsRes, docsRes] = await Promise.all([
      ctx.supabase
        .from("permit_requirements")
        .select("id, name, description, applicant_instructions, is_required, display_order")
        .eq("permit_type_id", app.permit_type_id)
        .eq("is_active", true)
        .order("display_order")
        .order("name"),
      ctx.supabase
        .from("application_documents")
        .select("id, requirement_id, document_status, is_current, uploaded_at")
        .eq("application_id", app.id)
        .eq("is_current", true),
    ]);

    if (reqsRes.error || docsRes.error) {
      return { ok: false, error: "Could not load requirements or document statuses." };
    }

    const docByReq = new Map((docsRes.data ?? []).map((d) => [d.requirement_id, d]));
    const requirements = (reqsRes.data ?? []).map((req) => {
      const doc = docByReq.get(req.id);
      return {
        requirement_name: req.name,
        is_required: req.is_required,
        uploaded: Boolean(doc),
        submission_status: doc ? doc.document_status : "not_uploaded",
        requires_resubmission: doc?.document_status === "needs_resubmission",
        instructions: req.applicant_instructions,
      };
    });

    return {
      ok: true,
      application_reference: app.reference_number,
      permit_type: app.permit_types?.name ?? null,
      requirements,
    };
  },
};

const searchKnowledgeInputSchema = z.object({
  query: z.string().trim().min(2).max(500),
  category: z.enum(categoryValues).optional(),
});

export const searchMunicipalKnowledgeTool: ToolDefinition<typeof searchKnowledgeInputSchema> = {
  name: "search_municipal_knowledge",
  description:
    "Search published municipal knowledge sources for official permit procedures, requirements, fees, policies, FAQs, or Citizen's Charter information.",
  parameters: {
    type: "OBJECT",
    properties: {
      query: { type: "STRING", description: "Search question or keywords." },
      category: {
        type: "STRING",
        enum: categoryValues,
        description: "Optional knowledge category filter.",
      },
    },
    required: ["query"],
  },
  inputSchema: searchKnowledgeInputSchema,
  async execute(input, ctx) {
    const res = await searchPublishedKnowledge(input.query, {
      category: input.category,
      embeddingProvider: ctx.embeddingProvider,
    });

    if (!res.configured) {
      return { ok: false, configured: false, error: res.error ?? "Knowledge search is not configured." };
    }
    if (res.error) {
      return { ok: false, error: res.error };
    }

    for (const chunk of res.chunks) {
      if (!ctx.retrievedChunks.some((c) => c.chunk_id === chunk.chunk_id)) {
        ctx.retrievedChunks.push(chunk);
      }
    }

    return {
      ok: true,
      result_count: res.chunks.length,
      chunks: res.chunks.map((c) => ({
        chunk_id: c.chunk_id,
        source_title: c.source_title,
        source_category: c.source_category,
        source_version: c.source_version,
        page_number: c.page_number,
        section_heading: c.section_heading,
        content_reference: c.content_reference,
        similarity: Number(c.similarity.toFixed(3)),
        content: c.content,
      })),
    };
  },
};

export const explainApplicationStatusTool: ToolDefinition<typeof applicationSelectorSchema> = {
  name: "explain_application_status",
  description:
    "Explain an applicant's current application status using actual application data and published municipal knowledge.",
  parameters: {
    type: "OBJECT",
    properties: {
      application_id: { type: "STRING", description: "UUID of the application." },
      reference_number: { type: "STRING", description: "Reference number, e.g. PTY-2026-000001." },
    },
  },
  inputSchema: applicationSelectorSchema,
  async execute(input, ctx) {
    const statusData = await getApplicationStatusTool.execute(input, ctx);
    if (!statusData.ok) return statusData;

    const app = statusData.application as { application_status: string; permit_type: string | null };
    const knowledge = await searchMunicipalKnowledgeTool.execute(
      {
        query: `application status ${app.application_status} ${app.permit_type ?? "business permit"} next steps`,
      },
      ctx,
    );

    return {
      ok: true,
      application: statusData.application,
      timeline: statusData.timeline,
      published_guidance: knowledge.ok ? knowledge.chunks : [],
    };
  },
};

export const prepareDocumentChecklistTool: ToolDefinition<typeof applicationSelectorSchema> = {
  name: "prepare_document_checklist",
  description:
    "Generate a personalized document checklist based on the applicant's actual application requirements and submission statuses.",
  parameters: {
    type: "OBJECT",
    properties: {
      application_id: { type: "STRING", description: "UUID of the application." },
      reference_number: { type: "STRING", description: "Reference number, e.g. PTY-2026-000001." },
    },
  },
  inputSchema: applicationSelectorSchema,
  async execute(input, ctx) {
    const reqData = await getMissingRequirementsTool.execute(input, ctx);
    if (!reqData.ok) return reqData;

    const items = reqData.requirements as {
      requirement_name: string;
      is_required: boolean;
      uploaded: boolean;
      submission_status: string;
      requires_resubmission: boolean;
      instructions: string | null;
    }[];

    return {
      ok: true,
      application_reference: reqData.application_reference,
      permit_type: reqData.permit_type,
      summary: {
        total_requirements: items.length,
        required_missing: items.filter((i) => i.is_required && !i.uploaded).length,
        needs_resubmission: items.filter((i) => i.requires_resubmission).length,
        accepted: items.filter((i) => i.submission_status === "accepted").length,
      },
      checklist: items,
    };
  },
};

const reverificationInputSchema = z.object({
  document_id: z.string().uuid("Valid document_id UUID is required."),
});

export const initiateDocumentReverificationTool: ToolDefinition<typeof reverificationInputSchema> = {
  name: "initiate_document_reverification",
  description:
    "Request reprocessing of a document through the Phase 5 automated verification workflow when authorized (BPLO personnel only).",
  parameters: {
    type: "OBJECT",
    properties: {
      document_id: { type: "STRING", description: "UUID of the application document." },
    },
    required: ["document_id"],
  },
  inputSchema: reverificationInputSchema,
  async execute(input, ctx) {
    // Phase 5 automated verification is strictly restricted to BPLO personnel.
    if (ctx.user.dbRole !== "bplo_personnel") {
      return {
        ok: false,
        available: false,
        error:
          "Automated document verification can only be initiated by authorized BPLO personnel. If a document is marked for resubmission, please upload a replacement on your application's Documents page.",
      };
    }

    const { data: verificationId, error } = await ctx.supabase.rpc("request_document_verification", {
      p_document: input.document_id,
    });
    if (error || !verificationId) {
      return {
        ok: false,
        available: true,
        error: error?.message || "Document verification could not be requested.",
      };
    }

    const run = await runVerificationAttempt(verificationId);
    return run.ok
      ? { ok: true, available: true, verification_id: verificationId, overall_result: run.overall }
      : { ok: false, available: true, error: run.error };
  },
};

export const TOOL_REGISTRY: Record<string, ToolDefinition> = {
  get_my_businesses: getMyBusinessesTool,
  get_my_applications: getMyApplicationsTool,
  get_application_status: getApplicationStatusTool,
  get_missing_requirements: getMissingRequirementsTool,
  search_municipal_knowledge: searchMunicipalKnowledgeTool,
  explain_application_status: explainApplicationStatusTool,
  prepare_document_checklist: prepareDocumentChecklistTool,
  initiate_document_reverification: initiateDocumentReverificationTool,
};

export function getToolDeclarations(): ToolDeclaration[] {
  return Object.values(TOOL_REGISTRY).map((t) => ({
    name: t.name,
    description: t.description,
    parameters: t.parameters,
  }));
}
