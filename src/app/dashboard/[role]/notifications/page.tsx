import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth/dal";
import { isRoleId } from "@/lib/roles";
import { PageHeader } from "@/components/ui/PageHeader";
import { notificationFilterSchema } from "@/lib/notifications/schemas";
import {
  getMyNotificationPreferences,
  getUnreadNotificationCount,
  listMyNotifications,
} from "@/lib/notifications/queries";
import { NotificationCenterClient } from "@/components/notifications/NotificationCenterClient";

export default async function NotificationsPage({
  params,
  searchParams,
}: PageProps<"/dashboard/[role]/notifications">) {
  const { role } = await params;
  if (!isRoleId(role)) notFound();
  const user = await requireRole(role);

  const sp = await searchParams;
  const parsed = notificationFilterSchema.safeParse(typeof sp.filter === "string" ? sp.filter : "all");
  const filter = parsed.success ? parsed.data : "all";

  const [notifications, unreadCount, preferences] = await Promise.all([
    listMyNotifications(filter),
    getUnreadNotificationCount(),
    getMyNotificationPreferences(),
  ]);

  return (
    <>
      <title>Notifications | Permitayo</title>
      <PageHeader
        title="Notification Center"
        description="Stay informed on application milestones, document reviews, and assigned tasks."
      />
      <NotificationCenterClient
        userId={user.id}
        role={role}
        activeFilter={filter}
        notifications={notifications}
        unreadCount={unreadCount}
        preferences={preferences}
      />
    </>
  );
}
