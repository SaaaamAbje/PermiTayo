import { ProviderError } from "@/lib/verification/providers/types";
import type {
  AgentChatProvider,
  AgentHistoryMessage,
  AgentTurnInput,
  AgentTurnOutput,
  EmbeddingProvider,
  EmbeddingTaskType,
} from "./types";

export const DEFAULT_CHAT_MODEL = "gemini-2.5-flash";
export const DEFAULT_EMBEDDING_MODEL = "gemini-embedding-001";
export const EMBEDDING_DIMENSIONS = 768;

const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";

type Fetch = typeof fetch;

export interface GeminiAiOptions {
  apiKey: string;
  model?: string;
  embeddingModel?: string;
  timeoutMs?: number;
  fetchImpl?: Fetch;
}

function handleHttpError(status: number): never {
  if (status === 429) {
    throw new ProviderError("rate_limited", "The AI provider is busy (rate limit). Try again in a minute.");
  }
  if (status === 401 || status === 403) {
    throw new ProviderError("auth_error", "The AI provider rejected the API key. Check GEMINI_API_KEY.");
  }
  if (status === 400) {
    throw new ProviderError("provider_error", "The AI provider rejected the request payload.");
  }
  throw new ProviderError("provider_error", `The AI provider returned an error (${status}).`);
}

export class GeminiEmbeddingClient implements EmbeddingProvider {
  readonly name = "gemini";
  readonly model: string;
  readonly dimensions = EMBEDDING_DIMENSIONS;
  private readonly apiKey: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: Fetch;

  constructor(opts: GeminiAiOptions) {
    if (!opts.apiKey) throw new ProviderError("not_configured", "GEMINI_API_KEY is not configured.");
    this.apiKey = opts.apiKey;
    this.model = opts.embeddingModel || DEFAULT_EMBEDDING_MODEL;
    this.timeoutMs = opts.timeoutMs ?? 25000;
    this.fetchImpl = opts.fetchImpl ?? fetch;
  }

  async embed(text: string, taskType: EmbeddingTaskType = "RETRIEVAL_QUERY"): Promise<number[]> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    let res: Response;
    try {
      res = await this.fetchImpl(`${ENDPOINT}/${encodeURIComponent(this.model)}:embedContent`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-goog-api-key": this.apiKey,
        },
        body: JSON.stringify({
          model: `models/${this.model}`,
          content: { parts: [{ text }] },
          taskType,
          outputDimensionality: this.dimensions,
        }),
        signal: controller.signal,
      });
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        throw new ProviderError("timeout", "The embedding request timed out.");
      }
      throw new ProviderError("provider_error", "The embedding provider could not be reached.");
    } finally {
      clearTimeout(timer);
    }

    if (!res.ok) handleHttpError(res.status);
    const body = (await res.json()) as { embedding?: { values?: number[] } };
    const values = body.embedding?.values;
    if (!Array.isArray(values) || values.length !== this.dimensions) {
      throw new ProviderError("invalid_response", "The embedding provider returned an unexpected vector shape.");
    }
    return values;
  }

  async embedBatch(texts: string[], taskType: EmbeddingTaskType = "RETRIEVAL_DOCUMENT"): Promise<number[][]> {
    if (texts.length === 0) return [];
    const results: number[][] = [];
    // Batch in groups of 20 to stay well within request payload limits.
    for (let i = 0; i < texts.length; i += 20) {
      const slice = texts.slice(i, i + 20);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      let res: Response;
      try {
        res = await this.fetchImpl(`${ENDPOINT}/${encodeURIComponent(this.model)}:batchEmbedContents`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-goog-api-key": this.apiKey,
          },
          body: JSON.stringify({
            requests: slice.map((text) => ({
              model: `models/${this.model}`,
              content: { parts: [{ text }] },
              taskType,
              outputDimensionality: this.dimensions,
            })),
          }),
          signal: controller.signal,
        });
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          throw new ProviderError("timeout", "The batch embedding request timed out.");
        }
        throw new ProviderError("provider_error", "The embedding provider could not be reached.");
      } finally {
        clearTimeout(timer);
      }

      if (!res.ok) handleHttpError(res.status);
      const body = (await res.json()) as { embeddings?: { values?: number[] }[] };
      const embeddings = body.embeddings;
      if (!Array.isArray(embeddings) || embeddings.length !== slice.length) {
        throw new ProviderError("invalid_response", "The batch embedding response count did not match.");
      }
      for (const item of embeddings) {
        if (!Array.isArray(item.values) || item.values.length !== this.dimensions) {
          throw new ProviderError("invalid_response", "An embedding vector had an unexpected dimension.");
        }
        results.push(item.values);
      }
    }
    return results;
  }
}

function toGeminiContents(messages: AgentHistoryMessage[]) {
  return messages.map((msg) => ({
    role: msg.role,
    parts: msg.parts.map((p) => {
      if (p.type === "text") return { text: p.text };
      if (p.type === "tool_call") return { functionCall: { name: p.name, args: p.args } };
      return { functionResponse: { name: p.name, response: p.response } };
    }),
  }));
}

export class GeminiAgentClient implements AgentChatProvider {
  readonly name = "gemini";
  readonly model: string;
  private readonly apiKey: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: Fetch;

  constructor(opts: GeminiAiOptions) {
    if (!opts.apiKey) throw new ProviderError("not_configured", "GEMINI_API_KEY is not configured.");
    this.apiKey = opts.apiKey;
    this.model = opts.model || DEFAULT_CHAT_MODEL;
    this.timeoutMs = opts.timeoutMs ?? 25000;
    this.fetchImpl = opts.fetchImpl ?? fetch;
  }

  async generateTurn(input: AgentTurnInput): Promise<AgentTurnOutput> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    let res: Response;
    try {
      res = await this.fetchImpl(`${ENDPOINT}/${encodeURIComponent(this.model)}:generateContent`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-goog-api-key": this.apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: input.systemInstruction }] },
          contents: toGeminiContents(input.messages),
          tools: input.tools.length > 0 ? [{ functionDeclarations: input.tools }] : undefined,
          generationConfig: { temperature: 0.1 },
        }),
        signal: controller.signal,
      });
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        throw new ProviderError("timeout", "The AI assistant took too long to respond.");
      }
      throw new ProviderError("provider_error", "The AI assistant could not be reached.");
    } finally {
      clearTimeout(timer);
    }

    if (!res.ok) handleHttpError(res.status);
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      throw new ProviderError("invalid_response", "The AI provider returned an unreadable response.");
    }

    const b = body as {
      promptFeedback?: { blockReason?: string };
      candidates?: {
        finishReason?: string;
        content?: {
          parts?: {
            text?: string;
            functionCall?: { name?: string; args?: Record<string, unknown> };
          }[];
        };
      }[];
    };

    if (b.promptFeedback?.blockReason) {
      throw new ProviderError("blocked", "The AI provider declined to process this request.");
    }
    const candidate = b.candidates?.[0];
    if (candidate?.finishReason && !["STOP", "MAX_TOKENS"].includes(candidate.finishReason)) {
      throw new ProviderError("blocked", "The AI provider stopped before finishing.");
    }

    const parts = candidate?.content?.parts ?? [];
    const textParts: string[] = [];
    const toolCalls: AgentTurnOutput["toolCalls"] = [];

    for (const part of parts) {
      if (typeof part.text === "string" && part.text.trim()) {
        textParts.push(part.text);
      }
      if (part.functionCall && typeof part.functionCall.name === "string") {
        toolCalls.push({
          name: part.functionCall.name,
          args: part.functionCall.args && typeof part.functionCall.args === "object" ? part.functionCall.args : {},
        });
      }
    }

    return {
      text: textParts.join("\n").trim(),
      toolCalls,
    };
  }
}

export function getAiProviders(): {
  configured: boolean;
  embedding: EmbeddingProvider | null;
  chat: AgentChatProvider | null;
  reason?: string;
} {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return { configured: false, embedding: null, chat: null, reason: "GEMINI_API_KEY is not set on the server." };
  }
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_CHAT_MODEL;
  const embeddingModel = process.env.GEMINI_EMBEDDING_MODEL?.trim() || DEFAULT_EMBEDDING_MODEL;
  return {
    configured: true,
    embedding: new GeminiEmbeddingClient({ apiKey, model, embeddingModel }),
    chat: new GeminiAgentClient({ apiKey, model, embeddingModel }),
  };
}
