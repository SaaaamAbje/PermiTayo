import { chunkDocument } from "../src/lib/knowledge/chunker.ts";
import { detectKnowledgeFileType, knowledgeSearchSchema, knowledgeSourceCreateSchema } from "../src/lib/knowledge/schemas.ts";
import { buildAssistantSystemPrompt } from "../src/lib/ai/prompts.ts";
import { GeminiAgentClient, GeminiEmbeddingClient } from "../src/lib/ai/providers/gemini.ts";
import { TOOL_REGISTRY } from "../src/lib/ai/tools/registry.ts";

const results = [];
async function test(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`PASS  ${name}`);
  } catch (err) {
    results.push({ name, ok: false, error: err instanceof Error ? err.message : String(err) });
    console.error(`FAIL  ${name}: ${err instanceof Error ? err.message : err}`);
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg ?? "assertion failed");
}

await test("chunker: preserves headings, page numbers, and applies overlap", () => {
  const pages = [
    {
      page: 1,
      text: [
        "# Business Permit Requirements",
        "",
        "Applicants must prepare their DTI or SEC registration and Barangay Clearance. ".repeat(12),
        "",
        "## Renewal Procedure",
        "",
        "Submit your previous Mayor's Permit and financial statement at the BPLO counter. ".repeat(12),
      ].join("\n"),
    },
    {
      page: 2,
      text: "# Fees and Schedules\n\nConsult the Municipal Treasurer schedule for assessment.",
    },
  ];

  const chunks = chunkDocument(pages, { chunkSize: 450, chunkOverlap: 80 });
  assert(chunks.length >= 4, `expected >= 4 chunks, got ${chunks.length}`);
  assert(chunks[0].pageNumber === 1, "first chunk should preserve page 1");
  assert(chunks[0].sectionHeading === "Business Permit Requirements", "first chunk should preserve heading");
  assert(chunks.some((c) => c.sectionHeading === "Renewal Procedure"), "should detect second heading");
  assert(chunks[chunks.length - 1].pageNumber === 2, "last chunk should preserve page 2");
  assert(chunks.every((c, i) => c.chunkIndex === i), "chunkIndex should be sequential");
});

await test("file detection: accepts PDF magic bytes, TXT, MD; rejects binary/oversized", () => {
  const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]);
  const pdfRes = detectKnowledgeFileType(pdf, "charter.pdf");
  assert(pdfRes.ok && pdfRes.sourceType === "pdf" && pdfRes.mime === "application/pdf", "PDF should pass");

  const mdBytes = new TextEncoder().encode("# Title\n\nSome markdown guidance.");
  const mdRes = detectKnowledgeFileType(mdBytes, "guide.md");
  assert(mdRes.ok && mdRes.sourceType === "markdown", "Markdown should pass");

  const txtRes = detectKnowledgeFileType(mdBytes, "notes.txt");
  assert(txtRes.ok && txtRes.sourceType === "txt", "TXT should pass");

  const bin = new Uint8Array([0x00, 0x01, 0x02, 0x03]);
  const binRes = detectKnowledgeFileType(bin, "bad.txt");
  assert(!binRes.ok, "binary content disguised as .txt should be rejected");

  const exe = new TextEncoder().encode("not allowed extension");
  const extRes = detectKnowledgeFileType(exe, "script.sh");
  assert(!extRes.ok, "unsupported extension should be rejected");
});

await test("schemas: validates knowledge source creation and safe search queries", () => {
  const ok = knowledgeSourceCreateSchema.safeParse({
    title: "Sample Charter",
    sourceType: "article",
    category: "citizens_charter",
    rawContent: "Sample content",
  });
  assert(ok.success, "valid knowledge source should pass");

  const badSearch = knowledgeSearchSchema.safeParse({ q: "test,id.eq.1" });
  assert(!badSearch.success, "PostgREST filter characters should be rejected");
});

await test("tool registry: contains all 8 authorized tools and validates inputs", async () => {
  const expected = [
    "get_my_businesses",
    "get_my_applications",
    "get_application_status",
    "get_missing_requirements",
    "search_municipal_knowledge",
    "explain_application_status",
    "prepare_document_checklist",
    "initiate_document_reverification",
  ];
  for (const name of expected) {
    assert(Boolean(TOOL_REGISTRY[name]), `missing tool ${name}`);
  }

  // get_my_businesses rejects unexpected applicant_id argument (.strict())
  const strictRes = TOOL_REGISTRY.get_my_businesses.inputSchema.safeParse({ applicant_id: "someone-else" });
  assert(!strictRes.success, "get_my_businesses must reject arbitrary applicant_id");

  // initiate_document_reverification refuses applicant role cleanly
  const reverif = await TOOL_REGISTRY.initiate_document_reverification.execute(
    { document_id: "00000000-0000-0000-0000-000000000001" },
    {
      user: {
        id: "user-1",
        email: "a@example.com",
        fullName: "Test Applicant",
        phoneNumber: null,
        dbRole: "applicant",
        roleId: "applicant",
        status: "active",
        departments: [],
      },
      supabase: {},
      retrievedChunks: [],
    },
  );
  assert(reverif.ok === false && reverif.available === false, "applicant reverification should report unavailable");
});

await test("system prompt: enforces grounding, citations, and prompt injection defense", () => {
  const prompt = buildAssistantSystemPrompt({ dbRole: "applicant", fullName: "Juan Dela Cruz" });
  assert(prompt.includes("search_municipal_knowledge"), "must require knowledge search");
  assert(prompt.includes("NEVER cite"), "must forbid unretrieved citations");
  assert(prompt.includes("UNTRUSTED DATA"), "must mark user/retrieved content as untrusted");
  assert(prompt.includes("CANNOT approve, reject, or issue permits"), "must forbid permit decisions");
});

await test("Gemini clients: send x-goog-api-key header, 768 dims, and parse functionCall", async () => {
  let capturedHeader = "";
  const mockEmbedFetch = async (_url, init) => {
    capturedHeader = init.headers["x-goog-api-key"];
    return new Response(
      JSON.stringify({ embedding: { values: new Array(768).fill(0.01) } }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  };

  const embedClient = new GeminiEmbeddingClient({ apiKey: "test-secret", fetchImpl: mockEmbedFetch });
  const vec = await embedClient.embed("business permit renewal");
  assert(capturedHeader === "test-secret", "API key must be in x-goog-api-key header");
  assert(vec.length === 768, "embedding vector must have 768 dimensions");

  const mockChatFetch = async () =>
    new Response(
      JSON.stringify({
        candidates: [
          {
            finishReason: "STOP",
            content: {
              parts: [
                { functionCall: { name: "search_municipal_knowledge", args: { query: "renewal" } } },
              ],
            },
          },
        ],
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );

  const chatClient = new GeminiAgentClient({ apiKey: "test-secret", fetchImpl: mockChatFetch });
  const turn = await chatClient.generateTurn({
    systemInstruction: "system",
    messages: [{ role: "user", parts: [{ type: "text", text: "How do I renew?" }] }],
    tools: [],
  });
  assert(turn.toolCalls.length === 1 && turn.toolCalls[0].name === "search_municipal_knowledge", "should parse toolCall");
});

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} Phase 6 unit tests passed.`);
if (failed.length > 0) process.exit(1);
