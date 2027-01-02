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
  member_status?: string | null;
};

// RPC မရှိသေးလျှင် (SQL မပြေးရသေးလျှင်) PostgREST က ပြန်ပေးသော အမှား
function isMissingRpc(error: { code?: string; message?: string } | null) {
  if (!error) return false;
  const message = (error.message || "").toLowerCase();
  return (
    error.code === "PGRST202" ||
    error.code === "42883" ||
    message.includes("could not find the function") ||
    message.includes("schema cache")
  );
}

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
      setError("ချန်နယ် များကြည့်ရန် အကောင့်ဝင်ပါ။");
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

    let memberships: { channel_id: string; status?: string | null }[] = [];
    let counts: { channel_id: string }[] = [];

    if (ids.length) {
      // status column မရှိသေးလျှင် ၎င်းမပါဘဲ ပြန်ဖတ်သည် (tolerant)။
      const memberWithStatus = await supabase
        .from("py_community_channel_members")
        .select("channel_id,status")
        .eq("user_id", currentUserId)
        .in("channel_id", ids);
      if (!memberWithStatus.error) {
        memberships = (memberWithStatus.data || []) as typeof memberships;
      } else {
        const memberPlain = await supabase
          .from("py_community_channel_members")
          .select("channel_id")
          .eq("user_id", currentUserId)
          .in("channel_id", ids);
        memberships = memberPlain.data || [];
      }

      const countResult = await supabase
        .from("py_community_channel_members")
        .select("channel_id")
        .in("channel_id", ids);
      counts = countResult.data || [];
    }

    const statusByChannel = new Map(
      memberships.map((item) => [item.channel_id, item.status || "active"])
    );
    const joinedIds = new Set(memberships.map((item) => item.channel_id));
    const countMap = new Map<string, number>();

    counts.forEach((item) => {
      countMap.set(item.channel_id, (countMap.get(item.channel_id) || 0) + 1);
    });

    // သီးသန့်ချန်နယ်များကို အဖွဲ့ဝင် (pending အပါအဝင်) မဟုတ်လျှင် စာရင်းတွင် မပြပါ။
    setChannels(
      channelRows
        .map((channel) => ({
          ...channel,
          is_joined: channel.owner_id === currentUserId || joinedIds.has(channel.id),
          member_status: statusByChannel.get(channel.id) || null,
          member_count: countMap.get(channel.id) || 0,
        }))
        .filter((channel) => channel.visibility !== "private" || channel.is_joined)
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

    if (channel.owner_id === userId || channel.is_joined) {
      window.location.href = `/community/channels/${channel.id}`;
      return;
    }

    // သီးသန့်ချန်နယ်ကို ဖိတ်ခေါ်ချက်ဖြင့်သာ ဝင်နိုင်သည်။
    if (channel.visibility === "private") {
      setError("သီးသန့်ချန်နယ်ဖြစ်သောကြောင့် တိုက်ရိုက် စာရင်းသွင်းမရပါ။");
      return;
    }

    setBusyId(channel.id);
    setError("");

    try {
      // Ban ခံထားရသူ ပြန်ဝင်မရပါ (ban table မရှိသေးလျှင် tolerant)။
      try {
        const { data: banRow, error: banError } = await supabase
          .from("py_community_channel_bans")
          .select("user_id")
          .eq("channel_id", channel.id)
          .eq("user_id", userId)
          .maybeSingle();
        if (!banError && banRow) {
          setError("သင်သည် ဒီ ချန်နယ် မှ ပိတ်ပင် ခံထားရသောကြောင့် ပြန်ဝင်မရပါ။");
          return;
        }
      } catch { /* bans table may not exist yet */ }

      const { error: rpcError } = await supabase.rpc(
        "py_community_join_channel",
        { p_channel_id: channel.id }
      );

      if (!rpcError) {
        await loadChannels();
        return;
      }

      if (!isMissingRpc(rpcError)) {
        if (rpcError.message.toLowerCase().includes("duplicate")) {
          await loadChannels();
        } else {
          setError("စာရင်းသွင်းမရပါ။ " + rpcError.message);
        }
        return;
      }

      // RPC မရှိသေးမှသာ တိုက်ရိုက် insert လုပ်သည်။ join_approval ကို
      // tolerant ဖတ်ပြီး ဖွင့်ထားလျှင် pending status ဖြင့် သွင်းသည်။
      let joinApproval = false;
      try {
        const { data: ja, error: jaError } = await supabase
          .from("py_community_channels")
          .select("join_approval")
          .eq("id", channel.id)
          .maybeSingle();
        joinApproval = !jaError && !!(ja as { join_approval?: boolean } | null)?.join_approval;
      } catch { joinApproval = false; }

      const baseRow = {
        channel_id: channel.id,
        user_id: userId,
        role: "subscriber",
      };
      let joinError: { message: string } | null = null;
      if (joinApproval) {
        const pendingInsert = await supabase
          .from("py_community_channel_members")
          .insert({ ...baseRow, status: "pending" });
        if (pendingInsert.error) {
          const retry = await supabase
            .from("py_community_channel_members")
            .insert(baseRow);
          joinError = retry.error;
        }
      } else {
        const plainInsert = await supabase
          .from("py_community_channel_members")
          .insert(baseRow);
        joinError = plainInsert.error;
      }

      if (joinError && !joinError.message.toLowerCase().includes("duplicate")) {
        setError("စာရင်းသွင်းမရပါ။ " + joinError.message);
      } else {
        await loadChannels();
      }
    } finally {
      setBusyId("");
    }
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
              <h1 className="text-lg font-black text-[#791e30]">ချန်နယ်များ</h1>
            </div>
          </div>

        </div>

        <div className="mx-auto mt-4 max-w-2xl">
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="ချန်နယ် ရှာဖွေပါ..."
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
              {search ? "ရှာဖွေမှု မတွေ့ပါ" : "ချန်နယ် မရှိသေးပါ"}
            </h2>
            <p className="mt-1 text-sm text-[#927f70]">
              ချန်နယ်အသစ်ဖန်တီးရန် အောက်ညာဘက်ရှိ (+) ခလုတ်ကို နှိပ်ပါ။
            </p>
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
                  {channel.visibility === "private" ? " · သီးသန့်" : ""}
                </p>
              </div>

              <div className="flex shrink-0 flex-col gap-2">
                {channel.is_joined && channel.member_status === "pending" && channel.owner_id !== userId ? (
                  <>
                    <span className="rounded-xl bg-[#fff6e8] px-3 py-2 text-center text-xs font-bold text-[#791e30]">
                      ⏳ အတည်ပြုရန် စောင့်နေသည်
                    </span>
                    <button
                      type="button"
                      disabled={busyId === channel.id}
                      onClick={() => void leaveChannel(channel)}
                      className="rounded-xl border border-[#eadcc5] px-3 py-2 text-xs font-bold text-[#927f70] disabled:opacity-50"
                    >
                      တောင်းဆိုမှု ဖျက်ရန်
                    </button>
                  </>
                ) : channel.is_joined ? (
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
                        ထွက်ရန်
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
                    {busyId === channel.id ? "..." : "စာရင်းသွင်းရန်"}
                  </button>
                ) : (
                  <span className="rounded-xl bg-[#f5eadb] px-3 py-2 text-xs text-[#927f70]">
                    သီးသန့်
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
          ↻ ပြန်ဖွင့်
        </button>
      </section>
    </main>
  );
}
