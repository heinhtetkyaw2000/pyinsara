"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

type Channel = {
  id: string;
  title: string;
  username: string;
  description: string | null;
  avatar_path: string | null;
  owner_id: string;
  visibility: "public" | "private";
  created_at: string;
};

type ChannelNotification = {
  id: string;
  channel_id: string;
  actor_id: string | null;
  post_id: string | null;
  notification_type: string;
  is_read: boolean;
  created_at: string;
};

export default function ChannelsPage() {
  const [channels, setChannels] = useState<Channel[]>([]);
  const [notifications, setNotifications] = useState<ChannelNotification[]>([]);
  const [userId, setUserId] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState("");
  const [showNotifications, setShowNotifications] = useState(false);

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const loadNotifications = useCallback(async (uid: string) => {
    if (!uid) {
      setNotifications([]);
      return;
    }

    const { data, error } = await supabase
      .from("channel_notifications")
      .select("id,channel_id,actor_id,post_id,notification_type,is_read,created_at")
      .eq("recipient_id", uid)
      .order("created_at", { ascending: false })
      .limit(50);

    if (!error) {
      setNotifications((data || []) as ChannelNotification[]);
    }
  }, []);

  const load = useCallback(async () => {
    const { data: authData } = await supabase.auth.getUser();
    const uid = authData.user?.id || "";
    setUserId(uid);

    const { data, error } = await supabase
      .from("channels")
      .select("id,title,username,description,avatar_path,owner_id,visibility,created_at")
      .eq("status", "active")
      .order("created_at", { ascending: false });

    if (error) {
      setMessage(error.message);
    } else {
      setChannels(data || []);
    }

    await loadNotifications(uid);
    setLoading(false);
  }, [loadNotifications]);

  useEffect(() => {
    load();

    const sub = supabase.channel("channel-list")
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "channels",
      }, load)
      .subscribe();

    return () => {
      supabase.removeChannel(sub);
    };
  }, [load]);

  useEffect(() => {
    if (!userId) return;

    const sub = supabase.channel(`channel-notifications-${userId}`)
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "channel_notifications",
        filter: `recipient_id=eq.${userId}`,
      }, () => loadNotifications(userId))
      .subscribe();

    return () => {
      supabase.removeChannel(sub);
    };
  }, [userId, loadNotifications]);

  async function toggle(c: Channel) {
    if (!userId) {
      window.location.href = "/login";
      return;
    }

    if (c.owner_id === userId) return;

    if (c.visibility === "private") {
      setMessage("Private Channel သို့ ဖိတ်ကြားချက်ဖြင့်သာ ဝင်နိုင်ပါသည်။");
      return;
    }

    setBusy(c.id);

    const { data, error } = await supabase
      .from("channel_members")
      .select("user_id,role")
      .eq("channel_id", c.id)
      .eq("user_id", userId)
      .maybeSingle();

    if (error) {
      setMessage(error.message);
    } else if (data?.role === "subscriber") {
      const result = await supabase.from("channel_members")
        .delete()
        .eq("channel_id", c.id)
        .eq("user_id", userId)
        .eq("role", "subscriber");

      if (result.error) setMessage(result.error.message);
    } else if (!data) {
      const result = await supabase.from("channel_members").insert({
        channel_id: c.id,
        user_id: userId,
        role: "subscriber",
      });

      if (result.error) setMessage(result.error.message);
    }

    setBusy("");
  }

  async function openNotification(n: ChannelNotification) {
    if (!n.is_read) {
      const { error } = await supabase.from("channel_notifications")
        .update({ is_read: true })
        .eq("id", n.id)
        .eq("recipient_id", userId);

      if (error) {
        setMessage(error.message);
        return;
      }

      setNotifications((items) =>
        items.map((item) => item.id === n.id
          ? { ...item, is_read: true }
          : item)
      );
    }

    window.location.href = `/channels/${n.channel_id}`;
  }

  async function markAllRead() {
    const { error } = await supabase.from("channel_notifications")
      .update({ is_read: true })
      .eq("recipient_id", userId)
      .eq("is_read", false);

    if (error) {
      setMessage(error.message);
    } else {
      setNotifications((items) =>
        items.map((item) => ({ ...item, is_read: true }))
      );
    }
  }

  const filtered = channels.filter((c) => {
    const q = search.toLowerCase();
    return c.title.toLowerCase().includes(q) ||
      c.username.toLowerCase().includes(q);
  });

  return (
    <main className="min-h-screen bg-[#171316] p-4 text-[#F7F1E8]">
      <header className="mb-5 flex items-center justify-between gap-2">
        <h2 className="text-xl font-bold text-[#E2C17D]">
          📺 Channels
        </h2>

        <div className="flex gap-2">
          <button
            onClick={() => setShowNotifications(!showNotifications)}
            className="relative rounded-xl border border-[#B99558]/50 px-4 py-3"
          >
            🔔
            {unreadCount > 0 && (
              <span className="absolute -right-2 -top-2 rounded-full bg-red-600 px-2 text-xs">
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            )}
          </button>

          <Link
            href="/channels/create"
            className="rounded-xl bg-[#791E30] px-4 py-3 text-sm font-bold"
          >
            + ဖန်တီးမည်
          </Link>
        </div>
      </header>

      {showNotifications && (
        <section className="mb-5 rounded-2xl border border-[#B99558]/40 bg-[#251D22] p-4">
          <div className="mb-3 flex justify-between">
            <h3 className="font-bold text-[#E2C17D]">
              🔔 Notifications
            </h3>
            <button
              onClick={markAllRead}
              className="text-xs text-[#E2C17D]"
            >
              အားလုံးဖတ်ပြီး
            </button>
          </div>

          {!userId || notifications.length === 0 ? (
            <p className="py-4 text-center text-sm text-white/50">
              Notification မရှိသေးပါ။
            </p>
          ) : notifications.map((n) => (
            <button
              key={n.id}
              onClick={() => openNotification(n)}
              className={`mb-2 w-full rounded-xl p-3 text-left ${
                n.is_read ? "bg-white/5" : "bg-[#791E30]/30"
              }`}
            >
              <p className="text-sm font-semibold">
                {channels.find((c) => c.id === n.channel_id)?.title || "Channel"}
              </p>
              <p className="text-xs text-white/70">
                Post အသစ်တင်ထားပါတယ်။ ကြည့်ရန်နှိပ်ပါ။
              </p>
              <p className="mt-1 text-xs text-white/40">
                {new Date(n.created_at).toLocaleString()}
              </p>
            </button>
          ))}
        </section>
      )}

      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Channel ရှာဖွေပါ..."
        className="mb-4 w-full rounded-xl bg-white/10 p-3 text-white"
      />

      {message && (
        <p className="mb-3 text-sm text-red-300">{message}</p>
      )}

      {loading ? (
        <p>Loading...</p>
      ) : filtered.map((c) => (
        <article
          key={c.id}
          className="mb-3 rounded-2xl border border-[#B99558]/30 bg-[#251D22] p-4"
        >
          <div className="mb-3 flex items-center gap-3">
            <ChannelAvatar
              path={c.avatar_path}
              title={c.title}
            />

            <div className="min-w-0">
              <h3 className="font-bold text-[#E2C17D]">
                {c.title}
              </h3>
              <p className="text-xs text-white/50">
                @{c.username}
              </p>
            </div>
          </div>

          {c.description && (
            <p className="my-3 whitespace-pre-wrap text-sm text-white/80">
              {c.description}
            </p>
          )}

          <div className="flex gap-2">
            <Link
              href={`/channels/${c.id}`}
              className="flex-1 rounded-xl border border-[#B99558] p-3 text-center"
            >
              ကြည့်မည်
            </Link>

            {c.owner_id !== userId && (
              <button
                onClick={() => toggle(c)}
                disabled={busy === c.id}
                className="flex-1 rounded-xl bg-[#791E30] p-3 disabled:opacity-50"
              >
                {busy === c.id ? "..." : "Subscribe"}
              </button>
            )}
          </div>
        </article>
      ))}

      {!loading && !filtered.length && (
        <p className="py-10 text-center">
          Channel မတွေ့ပါ။
        </p>
      )}
    </main>
  );
}

function ChannelAvatar({
  path,
  title,
}: {
  path: string | null;
  title: string;
}) {
  const [url, setUrl] = useState("");

  useEffect(() => {
    let active = true;

    if (typeof path !== "string" || path.length === 0) {
      setUrl("");
      return;
    }

    const loadAvatar = async (filePath: string) => {
      const { data, error } = await supabase.storage
        .from("channel-media")
        .createSignedUrl(filePath, 3600);

      if (error) {
        console.error("Channel avatar error:", error.message);
        return;
      }

      if (active && data?.signedUrl) {
        setUrl(data.signedUrl);
      }
    };

    loadAvatar(path);

    return () => {
      active = false;
    };
  }, [path]);

  if (!url) {
    return (
      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-[#B99558]/40 bg-[#791E30] text-xl font-bold text-[#E2C17D]">
        {title.slice(0, 1)}
      </div>
    );
  }

  return (
    <img
      src={url}
      alt={`${title} avatar`}
      className="h-14 w-14 shrink-0 rounded-full border border-[#B99558]/50 object-cover"
    />
  );
}
