"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import OwlLoader from "@/components/owl-loader";

type Room = {
  id: string;
  room_type: "direct" | "group";
  title: string | null;
  description: string | null;
  created_by: string;
  updated_at: string;
};

type Member = {
  room_id: string;
  user_id: string;
  role: string;
  is_archived: boolean;
  is_pinned: boolean;
  is_muted: boolean;
};

type Message = {
  id: string;
  room_id: string;
  sender_id: string;
  message_type: string;
  content: string | null;
  is_deleted: boolean;
  created_at: string;
};

type Profile = {
  id: string;
  full_name: string | null;
  username: string | null;
};

export default function CommunityPage() {
  const [userId, setUserId] = useState("");
  const [rooms, setRooms] = useState<Room[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [allRoomMembers, setAllRoomMembers] = useState<Member[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);

  const [tab, setTab] = useState<"chats" | "groups" | "channels">("chats");
  const [search, setSearch] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [showCreateMenu, setShowCreateMenu] = useState(false);

  const [groupName, setGroupName] = useState("");
  const [groupDescription, setGroupDescription] = useState("");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const loadCommunity = useCallback(async () => {
    const { data: auth } = await supabase.auth.getUser();

    if (!auth.user) {
      window.location.href = "/login";
      return;
    }

    const uid = auth.user.id;
    setUserId(uid);

    const { data: myMembers, error: memberError } = await supabase
      .from("py_community_members")
      .select("room_id,user_id,role,is_archived,is_pinned,is_muted")
      .eq("user_id", uid);

    if (memberError) {
      setError("Member အချက်အလက် ရယူမရပါ။ " + memberError.message);
      setLoading(false);
      return;
    }

    const memberRows = (myMembers || []) as Member[];
    setMembers(memberRows);

    const roomIds = memberRows.map((m) => m.room_id);

    if (roomIds.length === 0) {
      setRooms([]);
      setMessages([]);
      setProfiles([]);
      setLoading(false);
      return;
    }

    const { data: roomData, error: roomError } = await supabase
      .from("py_community_rooms")
      .select("id,room_type,title,description,created_by,updated_at")
      .in("id", roomIds)
      .eq("is_active", true)
      .order("updated_at", { ascending: false });

    if (roomError) {
      setError("Chat ခန်း ရယူမရပါ။ " + roomError.message);
      setLoading(false);
      return;
    }

    setRooms((roomData || []) as Room[]);

    const { data: messageData, error: messageError } = await supabase
      .from("py_community_messages")
      .select("id,room_id,sender_id,message_type,content,is_deleted,created_at")
      .in("room_id", roomIds)
      .order("created_at", { ascending: false })
      .limit(200);

    if (messageError) {
      setError("Message ရယူမရပါ။ " + messageError.message);
    }

    setMessages((messageData || []) as Message[]);

    const { data: allMembers } = await supabase
      .from("py_community_members")
      .select("room_id,user_id,role,is_archived,is_pinned,is_muted")
      .in("room_id", roomIds);

    const allMemberRows = (allMembers || []) as Member[];
    setAllRoomMembers(allMemberRows);

    const otherIds = Array.from(
      new Set(
        allMemberRows
          .map((m) => m.user_id)
          .filter((id) => id !== uid)
      )
    );

    if (otherIds.length > 0) {
      const { data: profileData, error: profileError } = await supabase
        .from("profiles")
        .select("id,full_name,username")
        .in("id", otherIds);

      if (profileError) {
        setError("Profile ရယူမရပါ။ " + profileError.message);
      }

      setProfiles((profileData || []) as Profile[]);
    } else {
      setProfiles([]);
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    const refreshFromRealtime = () => { void loadCommunity(); };
    window.addEventListener("pyinsara:data-changed", refreshFromRealtime);
    return () => window.removeEventListener("pyinsara:data-changed", refreshFromRealtime);
  }, [loadCommunity]);

  useEffect(() => {
    loadCommunity();

    const channel = supabase
      .channel("py-community-list")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "py_community_messages",
        },
        () => loadCommunity()
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "py_community_members",
        },
        () => loadCommunity()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadCommunity]);

  const latestMessages = useMemo(() => {
    const result = new Map<string, Message>();

    for (const message of messages) {
      if (!result.has(message.room_id)) {
        result.set(message.room_id, message);
      }
    }

    return result;
  }, [messages]);

  const visibleRooms = useMemo(() => {
    return rooms
      .filter((room) => {
        const member = members.find((m) => m.room_id === room.id);

        if (!member) return false;
        if (member.is_archived !== showArchived) return false;

        if (tab === "groups" && room.room_type !== "group") return false;
        if (tab === "chats" && room.room_type !== "direct") return false;
        if (tab === "channels") return false;

        const otherMember = allRoomMembers.find(
          (m) => m.room_id === room.id && m.user_id !== userId
        );

        const profile = profiles.find(
          (p) => p.id === otherMember?.user_id
        );

        const title =
          room.title ||
          profile?.full_name ||
          profile?.username ||
          "တိုက်ရိုက်စကားပြော";

        return title.toLowerCase().includes(search.toLowerCase());
      })
      .sort((a, b) => {
        const aMember = members.find((m) => m.room_id === a.id);
        const bMember = members.find((m) => m.room_id === b.id);

        if (aMember?.is_pinned !== bMember?.is_pinned) {
          return aMember?.is_pinned ? -1 : 1;
        }

        const aDate =
          latestMessages.get(a.id)?.created_at || a.updated_at;

        const bDate =
          latestMessages.get(b.id)?.created_at || b.updated_at;

        return (
          new Date(bDate).getTime() -
          new Date(aDate).getTime()
        );
      });
  }, [
    rooms,
    members,
    profiles,
    allRoomMembers,
    userId,
    tab,
    search,
    showArchived,
    latestMessages,
  ]);

  async function createGroup(e: React.FormEvent) {
    e.preventDefault();

    if (!groupName.trim() || !userId) return;

    setSaving(true);
    setError("");

    const { data: room, error: roomError } = await supabase
      .from("py_community_rooms")
      .insert({
        room_type: "group",
        title: groupName.trim(),
        description: groupDescription.trim() || null,
        created_by: userId,
      })
      .select("id")
      .single();

    if (roomError || !room) {
      setError("Group ဖန်တီးမရပါ။ " + (roomError?.message || ""));
      setSaving(false);
      return;
    }

    const { error: memberError } = await supabase
      .from("py_community_members")
      .insert({
        room_id: room.id,
        user_id: userId,
        role: "owner",
      });

    if (memberError) {
      setError("Group Member ထည့်မရပါ။ " + memberError.message);
      setSaving(false);
      return;
    }

    setGroupName("");
    setGroupDescription("");
    setShowCreate(false);
    setTab("groups");

    await loadCommunity();
    setSaving(false);
  }

  async function togglePin(roomId: string, current: boolean) {
    const { error } = await supabase
      .from("py_community_members")
      .update({ is_pinned: !current })
      .eq("room_id", roomId)
      .eq("user_id", userId);

    if (error) {
      setError(error.message);
      return;
    }

    await loadCommunity();
  }

  async function toggleArchive(roomId: string, current: boolean) {
    const { error } = await supabase
      .from("py_community_members")
      .update({ is_archived: !current })
      .eq("room_id", roomId)
      .eq("user_id", userId);

    if (error) {
      setError(error.message);
      return;
    }

    await loadCommunity();
  }

  function roomTitle(room: Room) {
    if (room.title) return room.title;

    const other = allRoomMembers.find(
      (m) => m.room_id === room.id && m.user_id !== userId
    );

    const profile = profiles.find(
      (p) => p.id === other?.user_id
    );

    return (
      profile?.full_name ||
      profile?.username ||
      "တိုက်ရိုက်စကားပြော"
    );
  }

  function messagePreview(roomId: string) {
    const message = latestMessages.get(roomId);

    if (!message) return "စကားစတင်ပြောဆိုနိုင်ပါပြီ";
    if (message.is_deleted) return "ဤစာကို ဖျက်ထားသည်";
    if (message.message_type === "image") return "📷 ဓာတ်ပုံ";
    if (message.message_type === "video") return "🎥 ဗီဒီယို";
    if (message.message_type === "audio") return "🎤 အသံဖိုင်";
    if (message.message_type === "file") return "📎 ဖိုင်";

    return message.content || "စာအသစ်";
  }

  function formatTime(value: string) {
    return new Date(value).toLocaleTimeString("my-MM", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  if (loading) {
    return (
      <OwlLoader className="min-h-screen bg-[#fffaf5]" />
    );
  }

  return (
    <main className="min-h-screen bg-[#fffaf5] pb-24 text-[#302326]">
      <header className="sticky top-0 z-20 border-b border-[#eadcc8] bg-[#791e30] px-4 pb-4 pt-5 text-white shadow-sm">
        <div className="mx-auto flex max-w-2xl items-center justify-between">
          <div className="flex items-center gap-3">
            <img
              src="/pyinsara-logo.jpg"
              alt="Pyinsara"
              className="h-11 w-11 rounded-xl border border-[#e2c17d] bg-white object-contain p-1"
            />

            <div>
              <h1 className="text-xl font-bold">Community</h1>
              <p className="text-xs text-[#f2dcae]">
                ပဉ္စရာ ဆက်သွယ်ရေး
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/community/friends"
              className="rounded-xl border border-[#e2c17d] bg-[#e2c17d] px-3 py-2 text-sm font-bold text-[#4a1721]"
            >
              👥 Friends
            </Link>

            <button
              onClick={() => setShowArchived(!showArchived)}
              className="rounded-xl border border-white/30 px-3 py-2 text-sm"
            >
              {showArchived ? "← Chats" : "Archive"}
            </button>
          </div>
        </div>

        <div className="mx-auto mt-4 max-w-2xl">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="စကားပြောခန်း ရှာဖွေပါ..."
            className="w-full rounded-xl border border-white/20 bg-white px-4 py-3 text-sm text-[#302326] outline-none placeholder:text-stone-400 focus:ring-2 focus:ring-[#e2c17d]"
          />
        </div>

        <div className="mx-auto mt-4 grid max-w-2xl grid-cols-3 gap-2">
          {[
            ["chats", "Chats"],
            ["groups", "Groups"],
            ["channels", "Channels"],
          ].map(([value, label]) => (
            <button
              key={value}
              onClick={() => setTab(value as typeof tab)}
              className={`rounded-xl py-2 text-sm font-bold ${
                tab === value
                  ? "bg-[#e2c17d] text-[#4a1721]"
                  : "bg-white/10 text-white"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      <div className="mx-auto max-w-2xl px-4 pt-4">
        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {tab === "channels" ? (
          <section className="rounded-2xl border border-[#eadcc8] bg-white p-6 text-center">
            <div className="text-4xl">📢</div>
            <h2 className="mt-3 font-bold text-[#791e30]">
              Channels
            </h2>
            <p className="mt-2 text-sm text-stone-500">
              Channel စနစ်ကို နောက်အဆင့်မှာ တည်ဆောက်ပါမယ်။
            </p>
          </section>
        ) : (
          <>
            <div className="mb-3 flex items-center justify-between">
              <p className="text-sm font-bold text-[#791e30]">
                {showArchived
                  ? "Archived Chats"
                  : tab === "groups"
                    ? "Groups"
                    : "Chats"}
              </p>

              <span className="text-xs text-stone-500">
                {visibleRooms.length} ခန်း
              </span>
            </div>

            {visibleRooms.length === 0 ? (
              <div className="rounded-2xl border border-[#eadcc8] bg-white px-5 py-12 text-center">
                <div className="text-4xl">💬</div>

                <p className="mt-3 font-bold text-[#791e30]">
                  စကားပြောခန်း မရှိသေးပါ
                </p>

                <p className="mt-1 text-sm text-stone-500">
                  Group အသစ်ဖန်တီးပြီး စတင်အသုံးပြုနိုင်ပါတယ်။
                </p>
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-[#eadcc8] bg-white">
                {visibleRooms.map((room) => {
                  const member = members.find(
                    (m) => m.room_id === room.id
                  );

                  const message = latestMessages.get(room.id);

                  return (
                    <div
                      key={room.id}
                      className="flex items-center gap-3 border-b border-[#f1e8dd] px-3 py-3 last:border-0"
                    >
                      <Link
                        href={`/community/rooms/${room.id}`}
                        className="flex min-w-0 flex-1 items-center gap-3"
                      >
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#791e30] text-xl text-[#e2c17d]">
                          {room.room_type === "group" ? "👥" : "🦉"}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <p className="truncate font-bold text-[#302326]">
                              {roomTitle(room)}
                            </p>

                            {member?.is_pinned && (
                              <span className="text-xs text-[#b99558]">
                                📌
                              </span>
                            )}
                          </div>

                          <p className="mt-1 truncate text-sm text-stone-500">
                            {message?.sender_id === userId ? "သင်: " : ""}
                            {messagePreview(room.id)}
                          </p>
                        </div>

                        <span className="shrink-0 text-[11px] text-stone-400">
                          {message ? formatTime(message.created_at) : ""}
                        </span>
                      </Link>

                      <div className="flex shrink-0 flex-col gap-1">
                        <button
                          onClick={() =>
                            togglePin(room.id, !!member?.is_pinned)
                          }
                          className="rounded-lg px-2 py-1 text-xs text-[#9b7135]"
                          title="Pin"
                        >
                          {member?.is_pinned ? "📌" : "📍"}
                        </button>

                        <button
                          onClick={() =>
                            toggleArchive(room.id, !!member?.is_archived)
                          }
                          className="rounded-lg px-2 py-1 text-xs text-stone-400"
                          title="Archive"
                        >
                          {showArchived ? "↩️" : "📦"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {showCreate && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <form
              onSubmit={createGroup}
              className="w-full max-w-md space-y-4 rounded-2xl bg-white p-5 shadow-xl"
            >
              <h2 className="text-lg font-bold text-[#791e30]">
                Group အသစ်ဖန်တီးရန်
              </h2>

              <input
                required
                maxLength={80}
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="Group အမည်"
                className="w-full rounded-xl border p-3 outline-none focus:border-[#b99558]"
              />

              <textarea
                maxLength={500}
                value={groupDescription}
                onChange={(e) => setGroupDescription(e.target.value)}
                placeholder="Group အကြောင်းအရာ (မဖြည့်လည်းရသည်)"
                className="w-full rounded-xl border p-3 outline-none focus:border-[#b99558]"
              />

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="flex-1 rounded-xl border p-3 font-bold"
                >
                  မလုပ်တော့ပါ
                </button>

                <button
                  disabled={saving}
                  className="flex-1 rounded-xl bg-[#791e30] p-3 font-bold text-white disabled:opacity-50"
                >
                  {saving ? "ဖန်တီးနေသည်..." : "ဖန်တီးမည်"}
                </button>
              </div>
            </form>
          </div>
        )}

      </div>

      {!showArchived && (
        <>
          {showCreateMenu && (
            <div className="fixed bottom-44 right-5 z-40 w-60 overflow-hidden rounded-2xl border border-[#e2c17d] bg-white shadow-2xl">
              <Link
                href="/community/new-chat"
                onClick={() => setShowCreateMenu(false)}
                className="flex items-center gap-3 border-b border-[#f1e8dd] px-4 py-4 font-semibold text-[#302326] active:bg-[#fffaf5]"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#f7f1e8] text-xl">💬</span>
                <span>
                  New Chat
                  <span className="block text-xs font-normal text-stone-500">တစ်ဦးချင်း စကားပြောရန်</span>
                </span>
              </Link>

              <button
                type="button"
                onClick={() => {
                  setShowCreateMenu(false);
                  setTab("groups");
                  setShowCreate(true);
                }}
                className="flex w-full items-center gap-3 border-b border-[#f1e8dd] px-4 py-4 text-left font-semibold text-[#302326] active:bg-[#fffaf5]"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#f7f1e8] text-xl">👥</span>
                <span>
                  New Group
                  <span className="block text-xs font-normal text-stone-500">Group အသစ်ဖွဲ့ရန်</span>
                </span>
              </button>

              <Link
                href="/community/channels/create"
                onClick={() => setShowCreateMenu(false)}
                className="flex items-center gap-3 px-4 py-4 font-semibold text-[#302326] active:bg-[#fffaf5]"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#f7f1e8] text-xl">📢</span>
                <span>
                  New Channel
                  <span className="block text-xs font-normal text-stone-500">Channel အသစ်ဖန်တီးရန်</span>
                </span>
              </Link>
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowCreateMenu(!showCreateMenu)}
            className="fixed bottom-24 right-5 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-[#791e30] text-3xl text-[#e2c17d] shadow-lg ring-2 ring-[#e2c17d]"
            aria-label="Create new chat, group or channel"
          >
            {showCreateMenu ? "×" : "+"}
          </button>
        </>
      )}
    </main>
  );
}
