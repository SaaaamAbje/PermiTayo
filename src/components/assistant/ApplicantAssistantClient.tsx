"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, Info, MessageSquarePlus, Send, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { archiveConversationAction, sendAssistantMessageAction } from "@/lib/ai/actions";
import type { CitationItem } from "@/lib/ai/agent";

const SUGGESTED_QUESTIONS = [
  "What documents do I need for a new business permit?",
  "How do I renew my business permit?",
  "What does my current application status mean?",
  "Which documents have I not submitted yet?",
];

export interface AssistantMessageView {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  citations?: CitationItem[];
  createdAt: string;
}

export interface ConversationSummary {
  id: string;
  conversation_title: string;
  updated_at: string;
}

export function ApplicantAssistantClient({
  aiConfigured,
  initialConversations,
  initialConversationId,
  initialMessages,
}: {
  aiConfigured: boolean;
  initialConversations: ConversationSummary[];
  initialConversationId: string | null;
  initialMessages: AssistantMessageView[];
}) {
  const router = useRouter();
  const [conversationId, setConversationId] = useState<string | null>(initialConversationId);
  const [messages, setMessages] = useState<AssistantMessageView[]>(initialMessages);
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const seqRef = useRef(0);

  function sendText(text: string) {
    const trimmed = text.trim();
    if (!trimmed || pending) return;
    setError(null);
    setInput("");
    seqRef.current += 1;
    const tempId = `temp-${seqRef.current}`;

    const optimisticUser: AssistantMessageView = {
      id: tempId,
      role: "user",
      content: trimmed,
      createdAt: "",
    };
    setMessages((prev) => [...prev, optimisticUser]);

    startTransition(async () => {
      const res = await sendAssistantMessageAction({
        message: trimmed,
        conversationId,
      });

      if (!res.ok) {
        setError(res.error);
        if (res.conversationId && !conversationId) {
          setConversationId(res.conversationId);
        }
        return;
      }

      setConversationId(res.conversationId);
      seqRef.current += 1;
      const assistantId = `assistant-${seqRef.current}`;
      setMessages((prev) => [
        ...prev,
        {
          id: assistantId,
          role: "assistant",
          content: res.reply,
          citations: res.citations,
          createdAt: "",
        },
      ]);
      router.refresh();
    });
  }

  function startNewConversation() {
    setConversationId(null);
    setMessages([]);
    setError(null);
    router.push("/dashboard/applicant/assistant");
  }

  function archiveConversation(id: string) {
    startTransition(async () => {
      await archiveConversationAction(id);
      if (conversationId === id) {
        startNewConversation();
      } else {
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-4">
      <div
        role="note"
        className="flex gap-3 rounded-lg border border-brand-200 bg-brand-50 p-4 text-sm text-brand-950"
      >
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" aria-hidden="true" />
        <div>
          <p className="font-semibold">AI-assisted guidance · Municipality of Rosario, Batangas</p>
          <p className="mt-0.5 text-brand-900">
            Responses are grounded in published municipal knowledge sources and your own PermiTayo records.
            This assistant cannot approve, reject, or issue permits—authorized BPLO and municipal personnel make all official decisions.
          </p>
        </div>
      </div>

      {!aiConfigured ? (
        <div
          role="alert"
          className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
        >
          The AI assistant is not configured on this server yet (`GEMINI_API_KEY` is missing). Contact your administrator.
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-4">
        <Card className="lg:col-span-1">
          <CardHeader
            title="Conversations"
            action={
              <Button size="sm" variant="ghost" onClick={startNewConversation} title="New conversation">
                <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
                New
              </Button>
            }
          />
          <CardBody className="p-2">
            {initialConversations.length === 0 ? (
              <p className="px-3 py-4 text-xs text-slate-500">No past conversations yet.</p>
            ) : (
              <ul className="space-y-1">
                {initialConversations.map((c) => {
                  const active = c.id === conversationId;
                  return (
                    <li key={c.id} className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => router.push(`/dashboard/applicant/assistant?c=${c.id}`)}
                        className={`flex-1 truncate rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors ${
                          active
                            ? "bg-brand-50 text-brand-900"
                            : "text-slate-700 hover:bg-slate-100"
                        }`}
                      >
                        {c.conversation_title}
                      </button>
                      <button
                        type="button"
                        onClick={() => archiveConversation(c.id)}
                        aria-label={`Archive ${c.conversation_title}`}
                        className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardBody>
        </Card>

        <Card className="flex flex-col lg:col-span-3">
          <CardHeader
            title="Permit Assistant"
            description="Ask about permit requirements, procedures, or your application status."
            action={
              <Badge tone="brand">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                Grounded AI
              </Badge>
            }
          />

          <CardBody className="flex min-h-[24rem] flex-1 flex-col justify-between gap-4">
            <div className="space-y-4 overflow-y-auto pr-1">
              {messages.length === 0 ? (
                <div className="space-y-4 py-6 text-center">
                  <p className="text-sm text-slate-600">
                    Start by asking a question or selecting one of the suggested topics below:
                  </p>
                  <div className="flex flex-wrap justify-center gap-2">
                    {SUGGESTED_QUESTIONS.map((q) => (
                      <button
                        key={q}
                        type="button"
                        disabled={pending || !aiConfigured}
                        onClick={() => sendText(q)}
                        className="rounded-full border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-brand-400 hover:bg-brand-50 hover:text-brand-900 disabled:opacity-50"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                        m.role === "user"
                          ? "bg-brand-700 text-white"
                          : "border border-slate-200 bg-slate-50 text-slate-800"
                      }`}
                    >
                      <p className="whitespace-pre-wrap">{m.content}</p>
                    </div>

                    {m.role === "assistant" && m.citations && m.citations.length > 0 ? (
                      <div className="mt-2 max-w-[85%] rounded-lg border border-slate-200 bg-white p-2.5 text-xs text-slate-600">
                        <p className="mb-1 flex items-center gap-1 font-semibold text-slate-700">
                          <BookOpen className="h-3.5 w-3.5 text-brand-700" aria-hidden="true" />
                          Sources consulted
                        </p>
                        <ul className="space-y-1">
                          {m.citations.map((cit) => (
                            <li key={cit.chunkId} className="flex flex-wrap items-center gap-1.5">
                              <span className="font-medium text-slate-800">{cit.title}</span>
                              {cit.sectionHeading ? <span>· {cit.sectionHeading}</span> : null}
                              {cit.pageNumber ? <span>· p. {cit.pageNumber}</span> : null}
                              <Badge tone="neutral">v{cit.version}</Badge>
                              {cit.contentReference ? (
                                <span className="text-slate-400">({cit.contentReference})</span>
                              ) : null}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </div>
                ))
              )}

              {pending ? (
                <div className="flex items-start">
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-500">
                    Checking published municipal knowledge and your application records...
                  </div>
                </div>
              ) : null}
            </div>

            <div className="space-y-2 border-t border-slate-100 pt-3">
              {error ? <p className="text-sm font-medium text-red-700">{error}</p> : null}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendText(input);
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  maxLength={2000}
                  disabled={pending || !aiConfigured}
                  placeholder="Ask about business permit requirements, procedures, or your application..."
                  aria-label="Ask PermiTayo AI Assistant"
                  className="flex-1 rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-brand-600 focus:outline-none disabled:bg-slate-100"
                />
                <Button type="submit" disabled={pending || !aiConfigured || !input.trim()}>
                  <Send className="h-4 w-4" aria-hidden="true" />
                  Send
                </Button>
              </form>
            </div>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
