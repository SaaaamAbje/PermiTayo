export const KNOWLEDGE_BUCKET = "knowledge-sources";
export const MAX_KNOWLEDGE_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export const KNOWLEDGE_SOURCE_TYPES = [
  { value: "article", label: "Manual Article" },
  { value: "pdf", label: "PDF Document" },
  { value: "txt", label: "Text File (.txt)" },
  { value: "markdown", label: "Markdown File (.md)" },
  { value: "procedure", label: "Official Procedure" },
  { value: "requirement_reference", label: "Requirement Reference" },
  { value: "citizens_charter", label: "Citizen's Charter" },
  { value: "faq", label: "Approved FAQ" },
  { value: "policy", label: "Official Policy / Guidance" },
] as const;

export type KnowledgeSourceType = (typeof KNOWLEDGE_SOURCE_TYPES)[number]["value"];

export const KNOWLEDGE_CATEGORIES = [
  { value: "business_permits", label: "Business Permits" },
  { value: "requirements", label: "Requirements" },
  { value: "application_procedures", label: "Application Procedures" },
  { value: "fees_and_payments", label: "Fees and Payments" },
  { value: "municipal_policies", label: "Municipal Policies" },
  { value: "faq", label: "Frequently Asked Questions" },
  { value: "citizens_charter", label: "Citizen's Charter" },
  { value: "other", label: "Other" },
] as const;

export type KnowledgeCategory = (typeof KNOWLEDGE_CATEGORIES)[number]["value"];

export const KNOWLEDGE_STATUSES = [
  "draft",
  "processing",
  "pending_approval",
  "published",
  "archived",
  "processing_failed",
] as const;

export type KnowledgeStatus = (typeof KNOWLEDGE_STATUSES)[number];

export const KNOWLEDGE_STATUS_META: Record<
  KnowledgeStatus,
  { label: string; tone: "neutral" | "brand" | "warning" | "success" | "danger" }
> = {
  draft: { label: "Draft", tone: "neutral" },
  processing: { label: "Processing", tone: "brand" },
  pending_approval: { label: "Pending Approval", tone: "warning" },
  published: { label: "Published", tone: "success" },
  archived: { label: "Archived", tone: "neutral" },
  processing_failed: { label: "Processing Failed", tone: "danger" },
};

export const KNOWLEDGE_CATEGORY_LABELS: Record<KnowledgeCategory, string> = Object.fromEntries(
  KNOWLEDGE_CATEGORIES.map((c) => [c.value, c.label]),
) as Record<KnowledgeCategory, string>;

export const KNOWLEDGE_TYPE_LABELS: Record<KnowledgeSourceType, string> = Object.fromEntries(
  KNOWLEDGE_SOURCE_TYPES.map((t) => [t.value, t.label]),
) as Record<KnowledgeSourceType, string>;

export const ALLOWED_KNOWLEDGE_MIME_TYPES = [
  "application/pdf",
  "text/plain",
  "text/markdown",
] as const;

export const DEFAULT_CHUNK_SIZE = 1000;
export const DEFAULT_CHUNK_OVERLAP = 180;
export const DEFAULT_SIMILARITY_THRESHOLD = 0.45;
export const DEFAULT_TOP_K = 5;
