import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth/dal";
import { PageHeader } from "@/components/ui/PageHeader";
import { getAiProviders } from "@/lib/ai/providers/gemini";
import { getMyConversationMessages, listMyConversations } from "@/lib/ai/queries";
import type { CitationItem } from "@/lib/ai/agent";
import {
  ApplicantAssistantClient,
  type AssistantMessageView,
} from "@/components/assistant/ApplicantAssistantClient";

export default async function ApplicantAssistantPage({
  params,
  searchParams,
}: PageProps<"/dashboard/[role]/assistant">) {
  const { role } = await params;
  if (role !== "applicant") notFound();
  await requireRole("applicant");

  const sp = await searchParams;
  const selectedId = typeof sp.c === "string" && sp.c ? sp.c : null;

  const [conversations, activeDetail] = await Promise.all([
    listMyConversations(),
    selectedId ? getMyConversationMessages(selectedId) : Promise.resolve(null),
  ]);

  const initialMessages: AssistantMessageView[] = (activeDetail?.messages ?? []).map((m) => {
    const meta = (m.message_metadata ?? {}) as { citations?: CitationItem[] };
    return {
      id: m.id,
      role: m.role,
      content: m.content,
      citations: Array.isArray(meta.citations) ? meta.citations : undefined,
      createdAt: m.created_at,
    };
  });

  return (
    <>
      <title>AI Assistant | Permitayo</title>
      <PageHeader
        title="PermiTayo AI Assistant"
        description="Ask questions about Rosario business permit procedures, requirements, and your own applications."
      />
      <ApplicantAssistantClient
        aiConfigured={getAiProviders().configured}
        initialConversations={conversations}
        initialConversationId={activeDetail?.conversation.id ?? null}
        initialMessages={initialMessages}
      />
    </>
  );
}
