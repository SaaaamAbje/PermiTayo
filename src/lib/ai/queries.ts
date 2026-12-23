import "server-only";
import { createClient } from "@/lib/supabase/server";
import { requireRole, requireUser } from "@/lib/auth/dal";
import { isUuid } from "@/lib/business/queries";

export async function listMyConversations() {
  const user = await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ai_conversations")
    .select("id, conversation_title, conversation_status, created_at, updated_at")
    .eq("user_id", user.id)
    .eq("conversation_status", "active")
    .order("updated_at", { ascending: false })
    .limit(20);

  if (error) throw new Error("Could not load conversations.");
  return data ?? [];
}

export async function getMyConversationMessages(conversationId: string) {
  const user = await requireUser();
  if (!isUuid(conversationId)) return null;
  const supabase = await createClient();

  const { data: conv } = await supabase
    .from("ai_conversations")
    .select("id, conversation_title, created_at, updated_at")
    .eq("id", conversationId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!conv) return null;

  const { data: messages, error } = await supabase
    .from("ai_messages")
    .select("id, role, content, message_metadata, created_at")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true });

  if (error) throw new Error("Could not load conversation messages.");
  return { conversation: conv, messages: messages ?? [] };
}

export const AI_MONITOR_PAGE_SIZE = 20;

export async function getAiMonitoringData(filters: {
  status?: "running" | "completed" | "failed" | "timed_out";
  role?: string;
  dateFrom?: string;
  page: number;
}) {
  await requireRole("admin");
  const supabase = await createClient();
  const from = (filters.page - 1) * AI_MONITOR_PAGE_SIZE;

  let runsQuery = supabase
    .from("ai_agent_runs")
    .select(
      "id, user_id, conversation_id, run_status, provider, model, tool_calls_count, execution_metadata, started_at, completed_at, actor:profiles!ai_agent_runs_user_id_fkey(full_name, role)",
      { count: "exact" },
    )
    .order("started_at", { ascending: false })
    .range(from, from + AI_MONITOR_PAGE_SIZE - 1);

  if (filters.status) runsQuery = runsQuery.eq("run_status", filters.status);
  if (filters.dateFrom) runsQuery = runsQuery.gte("started_at", `${filters.dateFrom}T00:00:00Z`);

  const [runsRes, actionsRes, retrievalsRes, totalRuns, failedRuns, totalActions] = await Promise.all([
    runsQuery,
    supabase
      .from("ai_agent_actions")
      .select("id, agent_run_id, tool_name, input_metadata, output_metadata, execution_status, error_message, created_at")
      .order("created_at", { ascending: false })
      .limit(30),
    supabase
      .from("ai_retrieval_logs")
      .select("id, conversation_id, message_id, retrieved_chunk_ids, retrieval_metadata, created_at")
      .order("created_at", { ascending: false })
      .limit(20),
    supabase.from("ai_agent_runs").select("id", { count: "exact", head: true }),
    supabase.from("ai_agent_runs").select("id", { count: "exact", head: true }).in("run_status", ["failed", "timed_out"]),
    supabase.from("ai_agent_actions").select("id", { count: "exact", head: true }),
  ]);

  let runs = runsRes.data ?? [];
  if (filters.role) {
    runs = runs.filter((r) => r.actor?.role === filters.role);
  }

  return {
    runs,
    totalCount: runsRes.count ?? 0,
    actions: actionsRes.data ?? [],
    retrievals: retrievalsRes.data ?? [],
    stats: {
      totalRuns: totalRuns.count ?? 0,
      failedRuns: failedRuns.count ?? 0,
      totalActions: totalActions.count ?? 0,
    },
  };
}
