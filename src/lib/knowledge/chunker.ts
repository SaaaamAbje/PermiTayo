import { DEFAULT_CHUNK_OVERLAP, DEFAULT_CHUNK_SIZE } from "./constants";

export interface DocumentPageInput {
  page: number | null;
  text: string;
}

export interface ChunkOptions {
  chunkSize?: number;
  chunkOverlap?: number;
}

export interface DocumentChunk {
  chunkIndex: number;
  content: string;
  pageNumber: number | null;
  sectionHeading: string | null;
  metadata: {
    charCount: number;
    wordCount: number;
  };
}

/**
 * Detects Markdown headings (# Heading) or formal numbered/uppercase headings
 * (e.g. "SECTION 1: REQUIREMENTS", "1. GENERAL PROCEDURES").
 */
function extractHeading(line: string): string | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 180) return null;

  const mdMatch = /^#{1,6}\s+(.+)$/.exec(trimmed);
  if (mdMatch) return mdMatch[1].trim().slice(0, 300);

  if (/^(?:SECTION|ARTICLE|CHAPTER)\s+[A-Z0-9IVX]+[:.\s-]+.+$/i.test(trimmed)) {
    return trimmed.slice(0, 300);
  }

  return null;
}

function splitParagraphIntoSegments(paragraph: string, maxSize: number): string[] {
  if (paragraph.length <= maxSize) return [paragraph];

  const segments: string[] = [];
  // Split on sentence boundaries when possible so we avoid cutting mid-sentence.
  const sentences = paragraph.split(/(?<=[.!?])\s+/);
  let current = "";

  for (const sentence of sentences) {
    if (sentence.length > maxSize) {
      if (current) {
        segments.push(current.trim());
        current = "";
      }
      // Hard-split oversized single sentences at word boundaries.
      let start = 0;
      while (start < sentence.length) {
        let end = Math.min(start + maxSize, sentence.length);
        if (end < sentence.length) {
          const lastSpace = sentence.lastIndexOf(" ", end);
          if (lastSpace > start + Math.floor(maxSize * 0.5)) end = lastSpace;
        }
        segments.push(sentence.slice(start, end).trim());
        start = end;
      }
      continue;
    }

    const candidate = current ? `${current} ${sentence}` : sentence;
    if (candidate.length <= maxSize) {
      current = candidate;
    } else {
      if (current) segments.push(current.trim());
      current = sentence;
    }
  }
  if (current.trim()) segments.push(current.trim());
  return segments;
}

/**
 * Reusable chunking service for municipal knowledge documents.
 * Preserves page numbers and section headings, keeps structured paragraphs intact
 * where possible, and applies configurable overlap between adjacent chunks.
 */
export function chunkDocument(
  pages: DocumentPageInput[],
  options: ChunkOptions = {},
): DocumentChunk[] {
  const chunkSize = Math.max(200, Math.min(options.chunkSize ?? DEFAULT_CHUNK_SIZE, 4000));
  const overlap = Math.max(0, Math.min(options.chunkOverlap ?? DEFAULT_CHUNK_OVERLAP, Math.floor(chunkSize / 2)));

  const chunks: DocumentChunk[] = [];
  let activeHeading: string | null = null;
  let buffer = "";
  let bufferPage: number | null = null;
  let bufferHeading: string | null = null;

  const flush = () => {
    const trimmed = buffer.trim();
    if (!trimmed) return;
    chunks.push({
      chunkIndex: chunks.length,
      content: trimmed,
      pageNumber: bufferPage,
      sectionHeading: bufferHeading,
      metadata: {
        charCount: trimmed.length,
        wordCount: trimmed.split(/\s+/).filter(Boolean).length,
      },
    });
  };

  for (const page of pages) {
    const normalized = page.text.replace(/\r\n/g, "\n").trim();
    if (!normalized) continue;

    const blocks = normalized.split(/\n{2,}/);
    for (const rawBlock of blocks) {
      const block = rawBlock.trim();
      if (!block) continue;

      const firstLine = block.split("\n")[0] ?? "";
      const detectedHeading = extractHeading(firstLine);
      if (detectedHeading) {
        // Start a fresh chunk at a major heading so sections stay coherent.
        if (buffer.trim().length >= Math.floor(chunkSize * 0.35)) {
          flush();
          buffer = "";
        }
        activeHeading = detectedHeading;
      }

      const segments = splitParagraphIntoSegments(block, chunkSize);
      for (const seg of segments) {
        if (!buffer) {
          buffer = seg;
          bufferPage = page.page;
          bufferHeading = activeHeading;
          continue;
        }

        const candidate = `${buffer}\n\n${seg}`;
        if (candidate.length <= chunkSize) {
          buffer = candidate;
        } else {
          const previousText = buffer;
          flush();
          const overlapSlice =
            overlap > 0 && previousText.length > overlap
              ? previousText.slice(previousText.length - overlap).replace(/^\S*\s+/, "")
              : "";
          buffer = overlapSlice ? `${overlapSlice}\n\n${seg}` : seg;
          bufferPage = page.page;
          bufferHeading = activeHeading;
        }
      }
    }
  }

  flush();
  return chunks;
}
