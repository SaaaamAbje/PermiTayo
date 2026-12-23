import { z } from "zod";
import {
  KNOWLEDGE_CATEGORIES,
  KNOWLEDGE_SOURCE_TYPES,
  KNOWLEDGE_STATUSES,
  MAX_KNOWLEDGE_FILE_BYTES,
} from "./constants";

const categoryValues = KNOWLEDGE_CATEGORIES.map((c) => c.value) as [string, ...string[]];
const typeValues = KNOWLEDGE_SOURCE_TYPES.map((t) => t.value) as [string, ...string[]];

export const knowledgeSourceCreateSchema = z.object({
  title: z.string().trim().min(3, "Title must be at least 3 characters.").max(200, "Title is too long."),
  description: z.string().trim().max(2000, "Description is too long.").optional().default(""),
  sourceType: z.enum(typeValues),
  category: z.enum(categoryValues),
  contentReference: z.string().trim().max(500, "Reference is too long.").optional().default(""),
  rawContent: z.string().max(200000, "Content exceeds 200,000 characters.").optional().default(""),
});

export const knowledgeSourceUpdateSchema = z.object({
  sourceId: z.string().uuid("Invalid knowledge source."),
  title: z.string().trim().min(3, "Title must be at least 3 characters.").max(200, "Title is too long."),
  description: z.string().trim().max(2000, "Description is too long.").optional().default(""),
  category: z.enum(categoryValues),
  contentReference: z.string().trim().max(500, "Reference is too long.").optional().default(""),
  rawContent: z.string().max(200000, "Content exceeds 200,000 characters.").optional(),
  bumpVersion: z.boolean().optional().default(false),
  changeSummary: z.string().trim().max(300).optional().default(""),
});

export const knowledgeSearchSchema = z.object({
  q: z
    .string()
    .trim()
    .max(100)
    .regex(/^[a-zA-Z0-9\s\-_.'"]*$/, "Search contains unsupported characters.")
    .optional(),
  category: z.enum(categoryValues).optional(),
  status: z.enum(KNOWLEDGE_STATUSES).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});

export function detectKnowledgeFileType(
  bytes: Uint8Array,
  filename: string,
): { ok: true; mime: "application/pdf" | "text/plain" | "text/markdown"; sourceType: "pdf" | "txt" | "markdown" } | { ok: false; error: string } {
  if (bytes.byteLength === 0) return { ok: false, error: "The uploaded file is empty." };
  if (bytes.byteLength > MAX_KNOWLEDGE_FILE_BYTES) {
    return { ok: false, error: "File size exceeds the 10 MB limit." };
  }

  // Check PDF magic bytes (%PDF-)
  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return { ok: true, mime: "application/pdf", sourceType: "pdf" };
  }

  // Reject obvious binary files (null bytes in first 4 KB)
  const sampleLen = Math.min(bytes.length, 4096);
  for (let i = 0; i < sampleLen; i++) {
    if (bytes[i] === 0x00) {
      return { ok: false, error: "Unsupported binary file. Upload a PDF, TXT, or Markdown file." };
    }
  }

  const lower = filename.toLowerCase();
  if (lower.endsWith(".md") || lower.endsWith(".markdown")) {
    return { ok: true, mime: "text/markdown", sourceType: "markdown" };
  }
  if (lower.endsWith(".txt")) {
    return { ok: true, mime: "text/plain", sourceType: "txt" };
  }

  return { ok: false, error: "Unsupported file extension. Only .pdf, .txt, and .md files are allowed." };
}
