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

export default function ChannelsPage() {
  const [channels, setChannels] = useState<Channel[]>([]);
  const [userId, setUserId] = useState("");
  const [joined, setJoined] = useState<string[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  const loadChannels = useCallback(async () => {
    const { data: auth } = await supabase.auth.getUser();
    const uid = auth.user?.id || "";
    setUserId(uid);

    const { data, error } = await supabase
      .from("channels")
      .select("id,title,username,description,avatar_path,owner_id,visibility,created_at")
      .eq("status", "active")
      .eq("visibility", "public")
      .order("created_at", { ascending: false });

    if (error) {
      console.error(error);
      setLoading(false);
      return;
    }

    const list = (data || []) as Channel[];
    setChannels(list);

    const ids = list.map((c) => c.id);
    if (ids.length) {
      const { data: members } = await supabase
        .from("channel_members")
        .select("channel_id,user_id")
        .in("channel_id", ids);

      const nextCounts: Record<string, number> = {};
      const nextJoined: string[] = [];

      (members || []).forEach((m) => {
        nextCounts[m.channel_id] = (nextCounts[m.channel_id] || 0) + 1;
        if (m.user_id === uid) nextJoined.push(m.channel_id);
      });

      setCounts(nextCounts);
      setJoined(nextJoined);
    } else {
      setCounts({});
      setJoined([]);
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    loadChannels();

    const channel = supabase
      .channel("channels-main-feed")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "channels" },
        () => loadChannels()
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "channel_members" },
        () => loadChannels()
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [loadChannels]);

  async function toggleSubscribe(channelId: string) {
    if (!userId) {
      alert("Subscribe လုပ်ရန် Login ဝင်ပါ။");
      window.location.href = "/login";
      return;
    }

    if (joined.includes(channelId)) {
      const { error } = await supabase
        .from("channel_members")
        .delete()
        .eq("channel_id", channelId)
        .eq("user_id", userId);

      if (error) {
        alert(error.message);
        return;
      }
    } else {
      const { error } = await supabase
        .from("channel_members")
        .insert({
          channel_id: channelId,
          user_id: userId,
          role: "subscriber",
        });

      if (error) {
        alert(error.message);
        return;
      }
    }

    await loadChannels();
  }

  const filtered = channels.filter((c) =>
    `${c.title} ${c.username} ${c.description || ""}`
      .toLowerCase()
      .includes(search.toLowerCase())
  );

  return (
    <main className="min-h-screen bg-[#171316] pb-24 text-white">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#171316]/95 p-4 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-black text-[#D8B56D]">
              Pyinsara Channels
            </h1>
            <p className="text-xs text-white/50">
              Follow channels • Watch • Discover
            </p>
          </div>
          <Link
            href="/channels/create"
            className="rounded-full bg-[#861D2B] px-4 py-2 text-sm font-bold"
          >
            ＋ Create
          </Link>
        </div>

        <div className="mx-auto mt-3 max-w-3xl">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Channel ရှာရန်..."
            className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm outline-none focus:border-[#B99558]"
          />
        </div>
      </header>

      <section className="mx-auto max-w-3xl space-y-3 p-3">
        {loading ? (
          <p className="py-16 text-center text-white/50">
            Loading channels...
          </p>
        ) : filtered.length === 0 ? (
          <div className="py-20 text-center">
            <p className="font-bold">Channel မရှိသေးပါ။</p>
            <p className="mt-2 text-sm text-white/50">
              ပထမဆုံး Channel ကို ဖန်တီးလိုက်ပါ။
            </p>
          </div>
        ) : (
          filtered.map((c) => {
            const avatarUrl = c.avatar_path
              ? supabase.storage.from("channel-media").getPublicUrl(c.avatar_path).data.publicUrl
              : null;

            return (
              <article
                key={c.id}
                className="flex items-center gap-3 rounded-2xl border border-white/10 bg-[#241E22] p-3"
              >
                <Link
                  href={`/channels/${c.id}`}
                  className="flex min-w-0 flex-1 items-center gap-3"
                >
                  {avatarUrl ? (
                    <img
                      src={avatarUrl}
                      alt=""
                      className="h-14 w-14 shrink-0 rounded-full object-cover"
                    />
                  ) : (
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#861D2B] text-xl font-bold">
                      {c.title.charAt(0).toUpperCase()}
                    </div>
                  )}

                  <div className="min-w-0">
                    <h2 className="truncate font-bold">{c.title}</h2>
                    <p className="truncate text-xs text-[#D8B56D]">
                      @{c.username}
                    </p>
                    <p className="mt-1 line-clamp-2 text-xs text-white/50">
                      {c.description || "No description"}
                    </p>
                    <p className="mt-1 text-xs text-white/40">
                      {counts[c.id] || 0} subscribers
                    </p>
                  </div>
                </Link>

                {c.owner_id !== userId && (
                  <button
                    onClick={() => toggleSubscribe(c.id)}
                    className={`shrink-0 rounded-full px-3 py-2 text-xs font-bold ${
                      joined.includes(c.id)
                        ? "bg-white/10 text-white"
                        : "bg-[#861D2B] text-white"
                    }`}
                  >
                    {joined.includes(c.id) ? "Subscribed ✓" : "Subscribe"}
                  </button>
                )}

                {c.owner_id === userId && (
                  <span className="shrink-0 text-xs text-[#D8B56D]">
                    Owner
                  </span>
                )}
              </article>
            );
          })
        )}
      </section>
    </main>
  );
}
