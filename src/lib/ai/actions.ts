"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/dal";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { runAssistantTurn, type CitationItem } from "./agent";

const sendMessageSchema = z.object({
  message: z.string().trim().min(1, "Enter a question.").max(2000, "Message is too long (max 2000 characters)."),
  conversationId: z.string().uuid().nullable().optional(),
});

export type SendAssistantResult =
  | { ok: true; conversationId: string; reply: string; citations: CitationItem[] }
  | { ok: false; error: string; conversationId?: string };

export async function sendAssistantMessageAction(input: {
  message: string;
  conversationId?: string | null;
}): Promise<SendAssistantResult> {
  const user = await getCurrentUser();
  if (!user || user.status !== "active") {
    return { ok: false, error: "Please sign in with an active account to use the AI assistant." };
  }

  const rate = checkRateLimit(`ai-assistant:${user.id}`, { maxRequests: 15, windowMs: 60_000 });
  if (!rate.allowed) {
    return {
      ok: false,
      error: `Too many requests. Please wait ${rate.retryAfterSeconds} seconds before sending another message.`,
    };
  }

  const parsed = sendMessageSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid message." };
  }

  const result = await runAssistantTurn({
    user,
    message: parsed.data.message,
    conversationId: parsed.data.conversationId ?? null,
  });

  revalidatePath("/dashboard/applicant/assistant");
  if (!result.ok) return result;
  return {
    ok: true,
    conversationId: result.conversationId,
    reply: result.reply,
    citations: result.citations,
  };
}

export async function archiveConversationAction(conversationId: string): Promise<{ ok: boolean; error?: string }> {
  const user = await getCurrentUser();
  if (!user || user.status !== "active") return { ok: false, error: "Unauthorized." };
  if (!z.string().uuid().safeParse(conversationId).success) return { ok: false, error: "Invalid conversation." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("ai_conversations")
    .update({ conversation_status: "archived" })
    .eq("id", conversationId)
    .eq("user_id", user.id);

  if (error) return { ok: false, error: "Could not archive conversation." };
  revalidatePath("/dashboard/applicant/assistant");
  return { ok: true };
}
