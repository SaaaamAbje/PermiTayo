"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

/**
 * Subscribes to Supabase Realtime changes for a specific application owned by
 * the signed-in applicant and refreshes the Server Component view when updated.
 * Falls back gracefully if Realtime is unavailable.
 */
export function RealtimeApplicationRefresh({ applicationId }: { applicationId: string }) {
  const router = useRouter();

  useEffect(() => {
    let active = true;
    let channel: ReturnType<ReturnType<typeof createClient>["channel"]> | null = null;

    try {
      const supabase = createClient();
      channel = supabase
        .channel(`app-tracking-${applicationId}`)
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "permit_applications",
            filter: `id=eq.${applicationId}`,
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
          // Ignore cleanup errors when unconfigured.
        }
      }
    };
  }, [applicationId, router]);

  return null;
}
