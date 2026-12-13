"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import OwlLoader from "@/components/owl-loader";

type Channel = {
  id: string;
  title: string;
  username: string;
  description: string | null;
  avatar_path: string | null;
  visibility: string;
  owner_id: string;
  created_at: string;
  member_count?: number;
  is_joined?: boolean;
};

export default function ChannelsPage() {
  const [channels, setChannels] = useState<Channel[]>([]);
  const [userId, setUserId] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");

  const loadChannels = useCallback(async () => {
    setLoading(true);
    setError("");

    const { data: auth } = await supabase.auth.getUser();
    const currentUserId = auth.user?.id || "";
    setUserId(currentUserId);

    if (!currentUserId) {
      setChannels([]);
      setLoading(false);
      setError("Channel များကြည့်ရန် Login ဝင်ပါ။");
      return;
    }

    const { data, error: channelError } = await supabase
      .from("py_community_channels")
      .select("id,title,username,description,avatar_path,visibility,owner_id,created_at")
      .eq("is_active", true)
      .order("created_at", { ascending: false });

    if (channelError) {
      setError(channelError.message);
      setChannels([]);
      setLoading(false);
      return;
    }

    const channelRows = (data || []) as Channel[];
    const ids = channelRows.map((channel) => channel.id);

    let memberships: { channel_id: string }[] = [];
    let counts: { channel_id: string }[] = [];

    if (ids.length) {
      const [memberResult, countResult] = await Promise.all([
        supabase
          .from("py_community_channel_members")
          .select("channel_id")
          .eq("user_id", currentUserId)
          .in("channel_id", ids),
        supabase
          .from("py_community_channel_members")
          .select("channel_id")
          .in("channel_id", ids),
      ]);

      memberships = memberResult.data || [];
      counts = countResult.data || [];
    }

    const joinedIds = new Set(memberships.map((item) => item.channel_id));
    const countMap = new Map<string, number>();

    counts.forEach((item) => {
      countMap.set(item.channel_id, (countMap.get(item.channel_id) || 0) + 1);
    });

    setChannels(
      channelRows.map((channel) => ({
        ...channel,
        is_joined: channel.owner_id === currentUserId || joinedIds.has(channel.id),
        member_count: countMap.get(channel.id) || 0,
      }))
    );

    setLoading(false);
  }, []);

  useEffect(() => {
    const refreshFromRealtime = () => { void loadChannels(); };
    window.addEventListener("pyinsara:data-changed", refreshFromRealtime);
    return () => window.removeEventListener("pyinsara:data-changed", refreshFromRealtime);
  }, [loadChannels]);

  useEffect(() => {
    void loadChannels();
  }, [loadChannels]);

  async function joinChannel(channel: Channel) {
    if (!userId || busyId) return;

    if (channel.owner_id === userId) {
      window.location.href = `/community/channels/${channel.id}`;
      return;
    }

    setBusyId(channel.id);
    setError("");

    const { error: joinError } = await supabase
      .from("py_community_channel_members")
      .insert({
        channel_id: channel.id,
        user_id: userId,
        role: "subscriber",
      });

    if (joinError && !joinError.message.toLowerCase().includes("duplicate")) {
      setError(joinError.message);
    } else {
      await loadChannels();
    }

    setBusyId("");
  }

  async function leaveChannel(channel: Channel) {
    if (!userId || busyId || channel.owner_id === userId) return;

    setBusyId(channel.id);
    setError("");

    const { error: leaveError } = await supabase
      .from("py_community_channel_members")
      .delete()
      .eq("channel_id", channel.id)
      .eq("user_id", userId);

    if (leaveError) {
      setError(leaveError.message);
    } else {
      await loadChannels();
    }

    setBusyId("");
  }

  const filteredChannels = channels.filter((channel) => {
    const keyword = search.trim().toLowerCase();
    return (
      !keyword ||
      channel.title.toLowerCase().includes(keyword) ||
      channel.username.toLowerCase().includes(keyword) ||
      (channel.description || "").toLowerCase().includes(keyword)
    );
  });

  return (
    <main className="min-h-screen bg-[#fffaf5] pb-8 text-[#302326]">
      <header className="sticky top-0 z-20 border-b border-[#eadcc5] bg-[#fffaf5]/95 px-4 py-4 backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/community"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#eadcc5] bg-white text-xl"
            >
              ←
            </Link>
            <div>
              <h1 className="text-lg font-black text-[#791e30]">Channels</h1>
              <p className="text-xs text-[#927f70]">Community Channels</p>
            </div>
          </div>

          <Link
            href="/community/channels/create"
            className="rounded-xl bg-[#791e30] px-4 py-2.5 text-sm font-bold text-[#f1d493]"
          >
            ＋ Create
          </Link>
        </div>

        <div className="mx-auto mt-4 max-w-2xl">
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Channel ရှာဖွေပါ..."
            className="w-full rounded-2xl border border-[#eadcc5] bg-white px-4 py-3 text-sm outline-none focus:border-[#b99558]"
          />
        </div>
      </header>

      <section className="mx-auto max-w-2xl space-y-3 px-4 py-4">
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <OwlLoader className="!min-h-[180px]" />
        ) : filteredChannels.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#d9c6a6] bg-white p-8 text-center">
            <div className="text-4xl">📢</div>
            <h2 className="mt-3 font-bold text-[#791e30]">
              {search ? "ရှာဖွေမှု မတွေ့ပါ" : "Channel မရှိသေးပါ"}
            </h2>
            <p className="mt-1 text-sm text-[#927f70]">
              Channel အသစ်တစ်ခု ဖန်တီးနိုင်ပါတယ်။
            </p>
            <Link
              href="/community/channels/create"
              className="mt-4 inline-block rounded-xl bg-[#791e30] px-5 py-3 text-sm font-bold text-[#f1d493]"
            >
              Create Channel
            </Link>
          </div>
        ) : (
          filteredChannels.map((channel) => (
            <article
              key={channel.id}
              className="flex items-center gap-3 rounded-2xl border border-[#eadcc5] bg-white p-3 shadow-sm"
            >
              <Link
                href={`/community/channels/${channel.id}`}
                className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-[#f5eadb] text-2xl"
              >
                {channel.avatar_path ? (
                  <img
                    src={channel.avatar_path}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                ) : (
                  "📢"
                )}
              </Link>

              <div className="min-w-0 flex-1">
                <Link
                  href={`/community/channels/${channel.id}`}
                  className="block truncate font-bold text-[#791e30]"
                >
                  {channel.title}
                </Link>
                <p className="truncate text-xs text-[#b99558]">
                  @{channel.username}
                </p>
                {channel.description && (
                  <p className="mt-1 line-clamp-2 text-xs text-[#927f70]">
                    {channel.description}
                  </p>
                )}
                <p className="mt-1 text-[11px] text-[#927f70]">
                  {channel.member_count || 0} subscribers
                  {channel.visibility === "private" ? " · Private" : ""}
                </p>
              </div>

              <div className="flex shrink-0 flex-col gap-2">
                {channel.is_joined ? (
                  <>
                    <Link
                      href={`/community/channels/${channel.id}`}
                      className="rounded-xl bg-[#791e30] px-3 py-2 text-xs font-bold text-[#f1d493]"
                    >
                      Open
                    </Link>
                    {channel.owner_id !== userId && (
                      <button
                        type="button"
                        disabled={busyId === channel.id}
                        onClick={() => void leaveChannel(channel)}
                        className="rounded-xl border border-[#eadcc5] px-3 py-2 text-xs font-bold text-[#927f70] disabled:opacity-50"
                      >
                        Leave
                      </button>
                    )}
                  </>
                ) : channel.visibility === "public" ? (
                  <button
                    type="button"
                    disabled={busyId === channel.id}
                    onClick={() => void joinChannel(channel)}
                    className="rounded-xl bg-[#791e30] px-3 py-2 text-xs font-bold text-[#f1d493] disabled:opacity-50"
                  >
                    {busyId === channel.id ? "..." : "Subscribe"}
                  </button>
                ) : (
                  <span className="rounded-xl bg-[#f5eadb] px-3 py-2 text-xs text-[#927f70]">
                    Private
                  </span>
                )}
              </div>
            </article>
          ))
        )}

        <button
          type="button"
          onClick={() => void loadChannels()}
          className="w-full rounded-xl border border-[#eadcc5] bg-white py-3 text-sm font-bold text-[#791e30]"
        >
          ↻ Refresh
        </button>
      </section>
    </main>
  );
}
