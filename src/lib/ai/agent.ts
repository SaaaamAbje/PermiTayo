import "server-only";
import type { CurrentUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { ProviderError } from "@/lib/verification/providers/types";
import { getAiProviders } from "./providers/gemini";
import type { AgentChatProvider, AgentHistoryMessage, EmbeddingProvider } from "./providers/types";
import { buildAssistantSystemPrompt } from "./prompts";
import { getToolDeclarations, TOOL_REGISTRY, type ToolContext } from "./tools/registry";
import type { RetrievedKnowledgeChunk } from "@/lib/knowledge/service";

export const MAX_TOOL_CALLS_PER_RUN = 5;
export const MAX_AGENT_ITERATIONS = 5;
export const AGENT_RUN_TIMEOUT_MS = 45000;

export interface CitationItem {
  chunkId: string;
  sourceId: string;
  title: string;
  category: string;
  version: number;
  pageNumber: number | null;
  sectionHeading: string | null;
  contentReference: string | null;
  similarity: number;
}

export interface AgentTurnResult {
  ok: true;
  conversationId: string;
  reply: string;
  citations: CitationItem[];
  runId: string;
}

export interface AgentTurnFailure {
  ok: false;
  error: string;
  conversationId?: string;
}

function toCitations(chunks: RetrievedKnowledgeChunk[]): CitationItem[] {
  const seen = new Set<string>();
  const out: CitationItem[] = [];
  for (const c of chunks) {
    const key = `${c.knowledge_source_id}:${c.page_number ?? ""}:${c.section_heading ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      chunkId: c.chunk_id,
      sourceId: c.knowledge_source_id,
      title: c.source_title,
      category: c.source_category,
      version: c.source_version,
      pageNumber: c.page_number,
      sectionHeading: c.section_heading,
      contentReference: c.content_reference,
      similarity: Number(c.similarity.toFixed(3)),
    });
  }
  return out;
}

/**
 * Executes one controlled agentic AI turn:
 * 1. Validates user & creates/loads owned conversation
 * 2. Stores user message
 * 3. Starts ai_agent_runs record
 * 4. Runs bounded tool-calling loop with Zod-validated, registry-checked tools
 * 5. Logs every tool execution & retrieval metadata
 * 6. Stores assistant response & citations, completes run
 */
export async function runAssistantTurn(input: {
  user: CurrentUser;
  message: string;
  conversationId?: string | null;
  chatProvider?: AgentChatProvider | null;
  embeddingProvider?: EmbeddingProvider | null;
}): Promise<AgentTurnResult | AgentTurnFailure> {
  const providers = getAiProviders();
  const chat = input.chatProvider ?? providers.chat;
  const embedding = input.embeddingProvider ?? providers.embedding;

  if (!chat) {
    return {
      ok: false,
      error: "The AI assistant is not configured yet (GEMINI_API_KEY is missing on the server).",
    };
  }

  const supabase = await createClient();
  let conversationId = input.conversationId ?? null;

  if (conversationId) {
    const { data: existing } = await supabase
      .from("ai_conversations")
      .select("id")
      .eq("id", conversationId)
      .eq("user_id", input.user.id)
      .maybeSingle();
    if (!existing) {
      return { ok: false, error: "Conversation not found." };
    }
  } else {
    const title = input.message.trim().slice(0, 80) || "New conversation";
    const { data: created, error: convErr } = await supabase
      .from("ai_conversations")
      .insert({ user_id: input.user.id, conversation_title: title })
      .select("id")
      .single();
    if (convErr || !created) {
      return { ok: false, error: "Could not start a new conversation." };
    }
    conversationId = created.id;
  }

  // Load recent conversation history before appending current turn.
  const { data: priorMessages } = await supabase
    .from("ai_messages")
    .select("role, content")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true })
    .limit(12);

  // Store user message.
  const { error: userMsgErr } = await supabase.from("ai_messages").insert({
    conversation_id: conversationId,
    role: "user",
    content: input.message.trim(),
  });
  if (userMsgErr) {
    return { ok: false, error: "Could not save your message.", conversationId };
  }

  const { data: runId, error: runErr } = await supabase.rpc("start_ai_agent_run", {
    p_conversation_id: conversationId,
    p_provider: chat.name,
    p_model: chat.model,
    p_metadata: { user_role: input.user.dbRole },
  });

  if (runErr || !runId) {
    return { ok: false, error: "Could not initialize AI execution log.", conversationId };
  }

  const startedAt = Date.now();
  const toolCtx: ToolContext = {
    user: input.user,
    supabase,
    embeddingProvider: embedding,
    retrievedChunks: [],
  };

  const history: AgentHistoryMessage[] = [
    ...(priorMessages ?? [])
      .filter((m) => m.role === "user" || m.role === "assistant")
      .map((m) => ({
        role: (m.role === "assistant" ? "model" : "user") as "user" | "model",
        parts: [{ type: "text" as const, text: m.content }],
      })),
    {
      role: "user",
      parts: [{ type: "text", text: input.message.trim() }],
    },
  ];

  const systemInstruction = buildAssistantSystemPrompt(input.user);
  const declarations = getToolDeclarations();

  let totalToolCalls = 0;
  let finalReply = "";

  try {
    for (let iteration = 0; iteration < MAX_AGENT_ITERATIONS; iteration++) {
      if (Date.now() - startedAt > AGENT_RUN_TIMEOUT_MS) {
        await supabase.rpc("complete_ai_agent_run", {
          p_run_id: runId,
          p_status: "timed_out",
          p_metadata: { duration_ms: Date.now() - startedAt },
        });
        return { ok: false, error: "The AI assistant timed out. Please try a shorter question.", conversationId };
      }

      const turn = await chat.generateTurn({
        systemInstruction,
        messages: history,
        tools: declarations,
      });

      if (turn.toolCalls.length === 0) {
        finalReply = turn.text;
        break;
      }

      const modelParts: AgentHistoryMessage["parts"] = [];
      if (turn.text) modelParts.push({ type: "text", text: turn.text });
      for (const call of turn.toolCalls) {
        modelParts.push({ type: "tool_call", name: call.name, args: call.args });
      }
      history.push({ role: "model", parts: modelParts });

      const responseParts: AgentHistoryMessage["parts"] = [];
      for (const call of turn.toolCalls) {
        if (totalToolCalls >= MAX_TOOL_CALLS_PER_RUN) {
          const deniedPayload = {
            ok: false,
            error: "Maximum tool calls per turn reached.",
          };
          await supabase.rpc("log_ai_agent_action", {
            p_run_id: runId,
            p_tool_name: call.name,
            p_input: call.args,
            p_output: deniedPayload,
            p_status: "denied",
            p_error: "Tool call limit exceeded",
          });
          responseParts.push({ type: "tool_result", name: call.name, response: deniedPayload });
          continue;
        }

        totalToolCalls += 1;
        const tool = TOOL_REGISTRY[call.name];
        if (!tool) {
          const deniedPayload = { ok: false, error: "Tool is not in the approved registry." };
          await supabase.rpc("log_ai_agent_action", {
            p_run_id: runId,
            p_tool_name: call.name.slice(0, 100),
            p_input: call.args,
            p_output: deniedPayload,
            p_status: "denied",
            p_error: "Unknown or unauthorized tool",
          });
          responseParts.push({ type: "tool_result", name: call.name, response: deniedPayload });
          continue;
        }

        const parsedArgs = tool.inputSchema.safeParse(call.args);
        if (!parsedArgs.success) {
          const invalidPayload = {
            ok: false,
            error: parsedArgs.error.issues[0]?.message ?? "Invalid tool arguments.",
          };
          await supabase.rpc("log_ai_agent_action", {
            p_run_id: runId,
            p_tool_name: tool.name,
            p_input: call.args,
            p_output: invalidPayload,
            p_status: "failed",
            p_error: invalidPayload.error,
          });
          responseParts.push({ type: "tool_result", name: tool.name, response: invalidPayload });
          continue;
        }

        try {
          const toolOutput = await tool.execute(parsedArgs.data, toolCtx);
          const status = toolOutput.ok === false ? "failed" : "succeeded";
          await supabase.rpc("log_ai_agent_action", {
            p_run_id: runId,
            p_tool_name: tool.name,
            p_input: parsedArgs.data as Record<string, unknown>,
            p_output: { ok: toolOutput.ok ?? true, keys: Object.keys(toolOutput) },
            p_status: status,
            p_error: typeof toolOutput.error === "string" ? toolOutput.error : null,
          });
          responseParts.push({ type: "tool_result", name: tool.name, response: toolOutput });
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Tool execution failed.";
          const errPayload = { ok: false, error: msg };
          await supabase.rpc("log_ai_agent_action", {
            p_run_id: runId,
            p_tool_name: tool.name,
            p_input: parsedArgs.data as Record<string, unknown>,
            p_output: errPayload,
            p_status: "failed",
            p_error: msg,
          });
          responseParts.push({ type: "tool_result", name: tool.name, response: errPayload });
        }
      }

      history.push({ role: "user", parts: responseParts });
    }

    if (!finalReply) {
      // Force one final synthesis turn without tools if the loop hit max iterations.
      const finalTurn = await chat.generateTurn({
        systemInstruction,
        messages: history,
        tools: [],
      });
      finalReply =
        finalTurn.text ||
        "I gathered the available information, but could not complete a summary. Please try asking a more specific question.";
    }

    const citations = toCitations(toolCtx.retrievedChunks);

    const { data: assistantMsg } = await supabase
      .from("ai_messages")
      .insert({
        conversation_id: conversationId,
        role: "assistant",
        content: finalReply,
        message_metadata: { citations, run_id: runId },
      })
      .select("id")
      .single();

    if (toolCtx.retrievedChunks.length > 0) {
      await supabase.rpc("log_ai_retrieval", {
        p_conversation_id: conversationId,
        p_message_id: assistantMsg?.id ?? null,
        p_chunk_ids: toolCtx.retrievedChunks.map((c) => c.chunk_id),
        p_metadata: {
          result_count: toolCtx.retrievedChunks.length,
          top_similarity: toolCtx.retrievedChunks[0]?.similarity ?? null,
          sources: citations.map((c) => ({ title: c.title, version: c.version })),
        },
      });
    }

    await supabase.rpc("complete_ai_agent_run", {
      p_run_id: runId,
      p_status: "completed",
      p_metadata: {
        duration_ms: Date.now() - startedAt,
        tool_calls_count: totalToolCalls,
        citations_count: citations.length,
      },
    });

    return {
      ok: true,
      conversationId,
      reply: finalReply,
      citations,
      runId,
    };
  } catch (err) {
    const code = err instanceof ProviderError ? err.code : "internal_error";
    const message = err instanceof ProviderError ? err.message : "The AI assistant encountered an unexpected error.";
    await supabase.rpc("complete_ai_agent_run", {
      p_run_id: runId,
      p_status: code === "timeout" ? "timed_out" : "failed",
      p_metadata: { error_code: code, error_message: message, duration_ms: Date.now() - startedAt },
    });
    return { ok: false, error: message, conversationId };
  }
}
