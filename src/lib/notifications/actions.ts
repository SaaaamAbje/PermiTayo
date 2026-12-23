"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { notificationPreferencesSchema } from "./schemas";

export async function markNotificationReadAction(notificationId: string): Promise<{ ok: boolean; error?: string }> {
  const user = await getCurrentUser();
  if (!user || user.status !== "active") return { ok: false, error: "Unauthorized." };
  if (!z.string().uuid().safeParse(notificationId).success) return { ok: false, error: "Invalid notification." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("mark_notification_read", { p_notification_id: notificationId });
  if (error) return { ok: false, error: "Could not mark notification as read." };

  revalidatePath(`/dashboard/${user.roleId}/notifications`);
  return { ok: true };
}

export async function markAllNotificationsReadAction(): Promise<{ ok: boolean; count?: number; error?: string }> {
  const user = await getCurrentUser();
  if (!user || user.status !== "active") return { ok: false, error: "Unauthorized." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("mark_all_notifications_read");
  if (error) return { ok: false, error: "Could not mark all notifications as read." };

  revalidatePath(`/dashboard/${user.roleId}/notifications`);
  return { ok: true, count: Number(data ?? 0) };
}

export async function saveNotificationPreferencesAction(input: {
  applicationStatusUpdates: boolean;
  documentVerificationUpdates: boolean;
  reviewAssignments: boolean;
  correctionRequests: boolean;
  deadlineReminders: boolean;
}): Promise<{ ok: boolean; error?: string }> {
  const user = await getCurrentUser();
  if (!user || user.status !== "active") return { ok: false, error: "Unauthorized." };

  const parsed = notificationPreferencesSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid preferences." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("upsert_notification_preferences", {
    p_application_status_updates: parsed.data.applicationStatusUpdates,
    p_document_verification_updates: parsed.data.documentVerificationUpdates,
    p_review_assignments: parsed.data.reviewAssignments,
    p_correction_requests: parsed.data.correctionRequests,
    p_deadline_reminders: parsed.data.deadlineReminders,
  });

  if (error) return { ok: false, error: "Could not save notification preferences." };
  revalidatePath(`/dashboard/${user.roleId}/notifications`);
  return { ok: true };
}
