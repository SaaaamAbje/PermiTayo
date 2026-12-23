/**
 * Provider-agnostic interfaces for Phase 6 embeddings and tool-calling chat.
 * Swap providers without touching the RAG pipeline, agent loop, or UI.
 */

export type EmbeddingTaskType = "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY";

export interface EmbeddingProvider {
  readonly name: string;
  readonly model: string;
  readonly dimensions: number;
  embed(text: string, taskType?: EmbeddingTaskType): Promise<number[]>;
  embedBatch(texts: string[], taskType?: EmbeddingTaskType): Promise<number[][]>;
}

export interface ToolDeclaration {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export type AgentHistoryPart =
  | { type: "text"; text: string }
  | { type: "tool_call"; name: string; args: Record<string, unknown> }
  | { type: "tool_result"; name: string; response: Record<string, unknown> };

export interface AgentHistoryMessage {
  role: "user" | "model";
  parts: AgentHistoryPart[];
}

export interface AgentTurnInput {
  systemInstruction: string;
  messages: AgentHistoryMessage[];
  tools: ToolDeclaration[];
}

export interface AgentToolCall {
  name: string;
  args: Record<string, unknown>;
}

export interface AgentTurnOutput {
  text: string;
  toolCalls: AgentToolCall[];
}

export interface AgentChatProvider {
  readonly name: string;
  readonly model: string;
  generateTurn(input: AgentTurnInput): Promise<AgentTurnOutput>;
}
