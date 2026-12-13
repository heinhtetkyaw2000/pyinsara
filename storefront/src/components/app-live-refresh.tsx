"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

// Keep this list aligned with public tables used by the app. Storage buckets are excluded.
const realtimeTables = [
  "admin_users",
  "categories",
  "customer_points",
  "dhamma_downloads",
  "dhamma_media",
  "expenses",
  "order_items",
  "orders",
  "point_transactions",
  "product_variants",
  "products",
  "profiles",
  "py_community_call_participants",
  "py_community_call_signals",
  "py_community_calls",
  "py_community_channel_members",
  "py_community_channel_posts",
  "py_community_channels",
  "py_community_friend_requests",
  "py_community_members",
  "py_community_messages",
  "py_community_reaction_types",
  "py_community_rooms",
  "store_settings",
  "wallet_accounts",
  "wallet_requests",
  "wallet_transactions",
] as const;

export default function AppLiveRefresh() {
  const router = useRouter();
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let active = true;
    const refresh = () => {
      if (!active) return;
      window.dispatchEvent(new Event("pyinsara:data-changed"));
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
      refreshTimer.current = setTimeout(() => {
        if (active) router.refresh();
      }, 350);
    };

    let channel = supabase.channel("pyinsara-app-wide-live-refresh");
    for (const table of realtimeTables) {
      channel = channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table },
        refresh
      );
    }
    channel.subscribe();

    const refreshOnReturn = () => {
      if (document.visibilityState === "visible") refresh();
    };
    const refreshOnOnline = () => refresh();
    window.addEventListener("focus", refreshOnReturn);
    document.addEventListener("visibilitychange", refreshOnReturn);
    window.addEventListener("online", refreshOnOnline);

    return () => {
      active = false;
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
      window.removeEventListener("focus", refreshOnReturn);
      document.removeEventListener("visibilitychange", refreshOnReturn);
      window.removeEventListener("online", refreshOnOnline);
      void supabase.removeChannel(channel);
    };
  }, [router]);

  return null;
}
