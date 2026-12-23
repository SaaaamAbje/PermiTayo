"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck, ExternalLink, Settings } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { formatDateTime } from "@/lib/format";
import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
  saveNotificationPreferencesAction,
} from "@/lib/notifications/actions";
import {
  isSafeNotificationUrl,
  NOTIFICATION_FILTERS,
  type NotificationFilter,
} from "@/lib/notifications/constants";

export interface NotificationItemView {
  id: string;
  application_id: string | null;
  notification_type: string;
  category: string;
  title: string;
  message: string;
  action_url: string | null;
  is_read: boolean;
  created_at: string;
  read_at: string | null;
  permit_applications: { reference_number: string | null } | null;
}

export interface NotificationPreferencesView {
  application_status_updates: boolean;
  document_verification_updates: boolean;
  review_assignments: boolean;
  correction_requests: boolean;
  deadline_reminders: boolean;
}

export function NotificationCenterClient({
  userId,
  role,
  activeFilter,
  notifications,
  unreadCount,
  preferences,
}: {
  userId: string;
  role: string;
  activeFilter: NotificationFilter;
  notifications: NotificationItemView[];
  unreadCount: number;
  preferences: NotificationPreferencesView;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [prefs, setPrefs] = useState<NotificationPreferencesView>(preferences);
  const [prefSaved, setPrefSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let channel: ReturnType<ReturnType<typeof createClient>["channel"]> | null = null;

    try {
      const supabase = createClient();
      channel = supabase
        .channel(`notif-center-${userId}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "notifications",
            filter: `recipient_user_id=eq.${userId}`,
          },
          () => {
            if (active) router.refresh();
          },
        )
        .subscribe();
    } catch {
      // Fallback: normal server rendering without Realtime.
    }

    return () => {
      active = false;
      if (channel) {
        try {
          const supabase = createClient();
          supabase.removeChannel(channel);
        } catch {
          // Ignore cleanup errors.
        }
      }
    };
  }, [userId, router]);

  function markRead(id: string) {
    setError(null);
    startTransition(async () => {
      const res = await markNotificationReadAction(id);
      if (!res.ok) setError(res.error ?? "Failed to update notification.");
      else router.refresh();
    });
  }

  function markAllRead() {
    setError(null);
    startTransition(async () => {
      const res = await markAllNotificationsReadAction();
      if (!res.ok) setError(res.error ?? "Failed to mark all as read.");
      else router.refresh();
    });
  }

  function savePreferences(e: React.FormEvent) {
    e.preventDefault();
    setPrefSaved(null);
    setError(null);
    startTransition(async () => {
      const res = await saveNotificationPreferencesAction({
        applicationStatusUpdates: prefs.application_status_updates,
        documentVerificationUpdates: prefs.document_verification_updates,
        reviewAssignments: prefs.review_assignments,
        correctionRequests: prefs.correction_requests,
        deadlineReminders: prefs.deadline_reminders,
      });
      if (!res.ok) setError(res.error ?? "Could not save preferences.");
      else {
        setPrefSaved("Notification preferences saved.");
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          title={`Notifications (${unreadCount} unread)`}
          description="Updates from your permit applications, document checks, and departmental reviews."
          action={
            unreadCount > 0 ? (
              <Button size="sm" variant="secondary" disabled={pending} onClick={markAllRead}>
                <CheckCheck className="h-4 w-4" aria-hidden="true" />
                Mark all as read
              </Button>
            ) : undefined
          }
        />

        <CardBody className="border-b border-slate-100">
          <nav aria-label="Notification filters" className="flex flex-wrap gap-2">
            {NOTIFICATION_FILTERS.map((f) => {
              const active = activeFilter === f.value;
              return (
                <Link
                  key={f.value}
                  href={`/dashboard/${role}/notifications${f.value === "all" ? "" : `?filter=${f.value}`}`}
                  className={
                    active
                      ? "rounded-full bg-brand-700 px-3.5 py-1.5 text-xs font-semibold text-white"
                      : "rounded-full border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  }
                >
                  {f.label}
                </Link>
              );
            })}
          </nav>
        </CardBody>

        {error ? (
          <CardBody className="border-b border-slate-100 bg-red-50 text-sm text-red-800">{error}</CardBody>
        ) : null}

        {notifications.length === 0 ? (
          <CardBody className="flex flex-col items-center gap-2 py-12 text-center">
            <Bell className="h-8 w-8 text-slate-400" aria-hidden="true" />
            <p className="text-sm font-medium text-slate-700">No notifications in this view</p>
            <p className="text-xs text-slate-500">
              Relevant application, document, and review updates will appear here automatically.
            </p>
          </CardBody>
        ) : (
          <ul className="divide-y divide-slate-100">
            {notifications.map((n) => {
              const safeUrl = isSafeNotificationUrl(n.action_url) ? n.action_url : null;
              return (
                <li
                  key={n.id}
                  className={`flex flex-wrap items-start justify-between gap-4 px-5 py-4 text-sm ${
                    n.is_read ? "bg-white" : "bg-brand-50/40"
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {!n.is_read ? <Badge tone="brand">Unread</Badge> : null}
                      <span className="font-semibold text-slate-900">{n.title}</span>
                      {n.permit_applications?.reference_number ? (
                        <Badge tone="neutral">{n.permit_applications.reference_number}</Badge>
                      ) : null}
                      <Badge tone="neutral">{n.category.replace(/_/g, " ")}</Badge>
                    </div>
                    <p className="text-slate-700">{n.message}</p>
                    <p className="text-xs text-slate-500">{formatDateTime(n.created_at)}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {safeUrl ? (
                      <Button href={safeUrl} size="sm" variant="secondary">
                        View
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    ) : null}
                    {!n.is_read ? (
                      <Button size="sm" variant="ghost" disabled={pending} onClick={() => markRead(n.id)}>
                        Mark as read
                      </Button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card>
        <CardHeader
          title="Notification preferences"
          description="Control which non-critical workflow updates you receive in PermiTayo. Essential security alerts are always delivered."
          action={<Settings className="h-4 w-4 text-slate-400" aria-hidden="true" />}
        />
        <CardBody>
          <form onSubmit={savePreferences} className="space-y-3 text-sm text-slate-700">
            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={prefs.application_status_updates}
                onChange={(e) => setPrefs((p) => ({ ...p, application_status_updates: e.target.checked }))}
                className="rounded border-slate-300"
              />
              Application status updates
            </label>
            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={prefs.document_verification_updates}
                onChange={(e) => setPrefs((p) => ({ ...p, document_verification_updates: e.target.checked }))}
                className="rounded border-slate-300"
              />
              Document verification &amp; review updates
            </label>
            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={prefs.review_assignments}
                onChange={(e) => setPrefs((p) => ({ ...p, review_assignments: e.target.checked }))}
                className="rounded border-slate-300"
              />
              Departmental review assignments
            </label>
            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={prefs.correction_requests}
                onChange={(e) => setPrefs((p) => ({ ...p, correction_requests: e.target.checked }))}
                className="rounded border-slate-300"
              />
              Correction &amp; clarification requests
            </label>
            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={prefs.deadline_reminders}
                onChange={(e) => setPrefs((p) => ({ ...p, deadline_reminders: e.target.checked }))}
                className="rounded border-slate-300"
              />
              Deadline reminders
            </label>

            {prefSaved ? <p className="text-sm font-medium text-emerald-700">{prefSaved}</p> : null}

            <div className="pt-2">
              <Button type="submit" size="sm" disabled={pending}>
                {pending ? "Saving..." : "Save preferences"}
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
