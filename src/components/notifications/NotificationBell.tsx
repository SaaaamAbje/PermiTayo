"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { dashboardHref, type RoleId } from "@/lib/roles";

export function NotificationBell({
  userId,
  role,
  initialUnreadCount,
}: {
  userId: string;
  role: RoleId;
  initialUnreadCount: number;
}) {
  const [liveUnreadCount, setLiveUnreadCount] = useState<number | null>(null);
  const unreadCount = liveUnreadCount ?? initialUnreadCount;

  useEffect(() => {
    let active = true;
    let channel: ReturnType<ReturnType<typeof createClient>["channel"]> | null = null;

    try {
      const supabase = createClient();
      const refreshUnread = async () => {
        const { count } = await supabase
          .from("notifications")
          .select("id", { count: "exact", head: true })
          .eq("recipient_user_id", userId)
          .eq("is_read", false);
        if (active && typeof count === "number") {
          setLiveUnreadCount(count);
        }
      };

      channel = supabase
        .channel(`notif-bell-${userId}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "notifications",
            filter: `recipient_user_id=eq.${userId}`,
          },
          () => {
            void refreshUnread();
          },
        )
        .subscribe();
    } catch {
      // Fallback: keep server-rendered unread count.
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
  }, [userId]);

  return (
    <Link
      href={dashboardHref(role, "notifications")}
      className="relative rounded-full p-2 text-slate-600 hover:bg-slate-100"
      aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : "Notifications"}
    >
      <Bell className="h-5 w-5" aria-hidden="true" />
      {unreadCount > 0 ? (
        <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
          {unreadCount > 99 ? "99+" : unreadCount}
        </span>
      ) : null}
    </Link>
  );
}
