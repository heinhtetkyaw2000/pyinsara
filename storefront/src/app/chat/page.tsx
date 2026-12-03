"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";

type Room = {
  id: string;
  room_type: string;
  title: string | null;
  created_at: string;
};

type ChatMessage = {
  id: string;
  room_id: string;
  sender_id: string;
  content: string | null;
  media_path: string | null;
  media_type: string | null;
  created_at: string;
  edited_at: string | null;
};

type Profile = {
  id: string;
  full_name?: string | null;
  username?: string | null;
  avatar_url?: string | null;
};

const PUBLIC_ROOM_ID = "7895e886-38eb-4683-b707-2af795fc0015";

export default function ChatPage() {
  const [userId, setUserId] = useState("");
  const [rooms, setRooms] = useState<Room[]>([]);
  const [activeRoom, setActiveRoom] = useState<Room | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [content, setContent] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [messageRoomIds, setMessageRoomIds] = useState<string[]>([]);
  const [tab, setTab] = useState("all");
  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const [mediaUrls, setMediaUrls] = useState<Record<string, string>>({});
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const fileRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const loadRooms = useCallback(async (uid: string) => {
    const { data: memberships, error: memberError } = await supabase
      .from("chat_room_members")
      .select("room_id")
      .eq("user_id", uid);

    if (memberError) {
      setError(memberError.message);
      return;
    }

    const roomIds = (memberships || []).map((item) => item.room_id);
    const ids = Array.from(new Set([...roomIds, PUBLIC_ROOM_ID]));

    const { data, error: roomError } = await supabase
      .from("chat_rooms")
      .select("id, room_type, title, created_at")
      .in("id", ids)
      .order("created_at", { ascending: false });

    if (roomError) {
      setError(roomError.message);
      return;
    }

    const roomList = (data || []) as Room[];
    setRooms(roomList);

    setActiveRoom((current) => {
      if (current && roomList.some((room) => room.id === current.id)) {
        return roomList.find((room) => room.id === current.id) || null;
      }
      return (
        roomList.find((room) => room.id === PUBLIC_ROOM_ID) ||
        roomList[0] ||
        null
      );
    });
  }, []);

  const loadMessages = useCallback(async (roomId: string) => {
    const { data, error: messageError } = await supabase
      .from("chat_messages")
      .select(
        "id, room_id, sender_id, content, media_path, media_type, created_at, edited_at"
      )
      .eq("room_id", roomId)
      .order("created_at", { ascending: true })
      .limit(200);

    if (messageError) {
      setError(messageError.message);
      return;
    }

    const messageList = (data || []) as ChatMessage[];
    setMessages(messageList);

    const urls: Record<string, string> = {};
    for (const message of messageList) {
      if (message.media_path) {
        const { data: signed } = await supabase.storage
          .from("chat-media")
          .createSignedUrl(message.media_path, 3600);

        if (signed?.signedUrl) urls[message.id] = signed.signedUrl;
      }
    }
    setMediaUrls(urls);


  }, [userId]);

  useEffect(() => {
    let mounted = true;

    async function initialize() {
      setLoading(true);
      setError("");

      const { data, error: authError } = await supabase.auth.getUser();

      if (!mounted) return;

      if (authError || !data.user) {
        setError("Chat အသုံးပြုရန် Login ဝင်ပေးပါ။");
        setLoading(false);
        return;
      }

      setUserId(data.user.id);
      await loadRooms(data.user.id);

      if (mounted) setLoading(false);
    }

    initialize();

    return () => {
      mounted = false;
    };
  }, [loadRooms]);

  useEffect(() => {
    if (!activeRoom) {
      setMessages([]);
      return;
    }

    loadMessages(activeRoom.id);
  }, [activeRoom, loadMessages]);

  useEffect(() => {
    if (!activeRoom) return;

    const channel = supabase
      .channel(`pyinsara-chat-${activeRoom.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "chat_messages",
          filter: `room_id=eq.${activeRoom.id}`,
        },
        () => loadMessages(activeRoom.id)
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [activeRoom, loadMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    let cancelled = false;

    async function searchAllMessages() {
      const term = search.trim();

      if (!term || rooms.length === 0) {
        setMessageRoomIds([]);
        return;
      }

      const roomIds = rooms.map((room) => room.id);

      const { data, error: searchError } = await supabase
        .from("chat_messages")
        .select("room_id")
        .in("room_id", roomIds)
        .ilike("content", `%${term}%`)
        .limit(500);

      if (cancelled) return;

      if (searchError) {
        console.error("Chat message search:", searchError.message);
        setMessageRoomIds([]);
        return;
      }

      setMessageRoomIds(
        Array.from(new Set((data || []).map((item) => item.room_id)))
      );
    }

    searchAllMessages();

    return () => {
      cancelled = true;
    };
  }, [search, rooms]);

  const roomName = (room: Room) =>
    room.id === PUBLIC_ROOM_ID
      ? "Pyinsara Community"
      : room.title || "Private Chat";

  const filteredRooms = rooms.filter((room) => {
    const term = search.trim().toLowerCase();
    const matchesSearch =
      !term ||
      roomName(room).toLowerCase().includes(term) ||
      messageRoomIds.includes(room.id);

    const matchesTab =
      tab === "all" ||
      (tab === "groups" && room.room_type === "group") ||
      (tab === "private" && room.room_type !== "public" && room.room_type !== "group") ||
      (tab === "community" && room.id === PUBLIC_ROOM_ID);

    return matchesSearch && matchesTab;
  });

  const lastMessage = (roomId: string) =>
    messages
      .filter((message) => message.room_id === roomId)
      .slice(-1)[0];

  const formatTime = (value: string) =>
    new Date(value).toLocaleTimeString("my-MM", {
      hour: "2-digit",
      minute: "2-digit",
    });

  const sendMessage = async () => {
    if (!activeRoom || !userId || !content.trim() || sending) return;

    setSending(true);
    setError("");

    const textToSend = content.trim();
    setContent("");

    const { error: sendError } = await supabase
      .from("chat_messages")
      .insert({
        room_id: activeRoom.id,
        sender_id: userId,
        content: textToSend,
      });

    if (sendError) {
      setContent(textToSend);
      setError(sendError.message);
    } else {
      await loadMessages(activeRoom.id);
    }

    setSending(false);
  };

  const uploadFile = async (file: File) => {
    if (!file || !activeRoom || !userId || sending) return;

    if (file.size > 50 * 1024 * 1024) {
      setError("ဖိုင်အရွယ်အစား 50MB ထက် မကျော်ရပါ။");
      return;
    }

    setSending(true);
    setError("");

    const extension = file.name.split(".").pop() || "file";
    const path = `${userId}/${crypto.randomUUID()}.${extension}`;

    const { error: uploadError } = await supabase.storage
      .from("chat-media")
      .upload(path, file);

    if (uploadError) {
      setError(uploadError.message);
      setSending(false);
      return;
    }

    const { error: insertError } = await supabase
      .from("chat_messages")
      .insert({
        room_id: activeRoom.id,
        sender_id: userId,
        content: file.name,
        media_path: path,
        media_type: file.type.startsWith("image/") ? "image" : "file",
      });

    if (insertError) {
      setError(insertError.message);
    } else {
      await loadMessages(activeRoom.id);
    }

    setSending(false);
  };

  const deleteMessage = async (message: ChatMessage) => {
    if (message.sender_id !== userId) return;
    if (!window.confirm("ဒီစာကို ဖျက်မှာ သေချာပါသလား။")) return;

    const { error: deleteError } = await supabase
      .from("chat_messages")
      .delete()
      .eq("id", message.id)
      .eq("sender_id", userId);

    if (deleteError) {
      setError(deleteError.message);
      return;
    }

    if (message.media_path) {
      await supabase.storage.from("chat-media").remove([message.media_path]);
    }

    if (activeRoom) await loadMessages(activeRoom.id);
  };

  const createPrivateChat = async () => {
    const otherUserId = window.prompt(
      "Private Chat ဖွင့်လိုသူ၏ User ID ကို ထည့်ပါ။"
    );

    if (!otherUserId?.trim() || otherUserId.trim() === userId) return;

    setError("");

    const { data, error: rpcError } = await supabase.rpc(
      "create_private_chat",
      { p_other_user: otherUserId.trim() }
    );

    if (rpcError) {
      setError(rpcError.message);
      return;
    }

    await loadRooms(userId);

    const newRoomId =
      typeof data === "string" ? data : data?.id || data?.room_id;

    if (newRoomId) {
      const { data: roomData } = await supabase
        .from("chat_rooms")
        .select("id, room_type, title, created_at")
        .eq("id", newRoomId)
        .single();

      if (roomData) {
        setRooms((current) => [
          roomData as Room,
          ...current.filter((room) => room.id !== roomData.id),
        ]);
        setActiveRoom(roomData as Room);
        setMobileChatOpen(true);
      }
    }
  };

  const selectRoom = (room: Room) => {
    setActiveRoom(room);
    setMobileChatOpen(true);
  };

  return (
    <main className="min-h-screen bg-[#f6f2ed] p-0 text-stone-800 sm:p-4 lg:p-6">
      <div className="mx-auto flex h-[100dvh] max-w-[1500px] flex-col overflow-hidden bg-white shadow-xl sm:h-[calc(100dvh-3rem)] sm:rounded-3xl sm:border sm:border-stone-200">
        <header className="flex h-[68px] shrink-0 items-center justify-between bg-[#8b1726] px-4 text-white sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white/15 text-xl font-black text-amber-200">
              P
            </div>
            <div>
              <h1 className="text-lg font-black tracking-wide">
                Pyinsara Chat
              </h1>
              <p className="text-[10px] text-red-100">
                Connect with your community
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={createPrivateChat}
            className="rounded-xl bg-amber-400 px-3 py-2 text-xs font-black text-red-950 shadow transition hover:bg-amber-300 sm:px-4 sm:text-sm"
          >
            + New Chat
          </button>
        </header>

        {error && (
          <div className="shrink-0 border-b border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex flex-1 items-center justify-center text-sm text-stone-500">
            Chat ဖွင့်နေပါသည်...
          </div>
        ) : (
          <div className="flex min-h-0 flex-1">
            <aside
              className={`${
                mobileChatOpen ? "hidden" : "flex"
              } w-full shrink-0 flex-col border-r border-stone-200 bg-white md:flex md:w-[340px] lg:w-[380px]`}
            >
              <div className="border-b border-stone-100 p-4">
                <h2 className="mb-3 text-lg font-black text-stone-800">
                  Messages
                </h2>

                <div className="relative">
                  <input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="လူ၊ Group၊ Community၊ စာများ ရှာရန်..."
                    className="w-full rounded-xl border border-[#B99558]/60 bg-[#F7F1E8] py-3 pl-4 pr-20 text-sm text-[#302326] outline-none transition focus:border-[#861D2B] focus:ring-2 focus:ring-[#B99558]/20"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch("")}
                      className="absolute right-10 top-1/2 -translate-y-1/2 text-stone-400"
                      aria-label="Clear search"
                    >
                      ✕
                    </button>
                  )}
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-lg text-[#861D2B]">
                    🔍
                  </span>
                </div>

                <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
                  {[
                    { id: "all", label: "All" },
                    { id: "private", label: "Private" },
                    { id: "groups", label: "Groups" },
                    { id: "community", label: "Community" },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setTab(item.id)}
                      className={`shrink-0 rounded-full px-3 py-2 text-xs font-bold transition ${
                        tab === item.id
                          ? "bg-[#8b1726] text-white"
                          : "bg-stone-100 text-stone-600 hover:bg-amber-100"
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto">
                {filteredRooms.map((room) => {
                  const latest = lastMessage(room.id);
                  const selected = activeRoom?.id === room.id;

                  return (
                    <button
                      key={room.id}
                      type="button"
                      onClick={() => selectRoom(room)}
                      className={`flex w-full items-center gap-3 border-b border-stone-100 px-4 py-4 text-left transition hover:bg-amber-50 ${
                        selected ? "bg-amber-50" : "bg-white"
                      }`}
                    >
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-red-800 to-red-600 text-lg font-black text-amber-100 shadow-sm">
                        {room.id === PUBLIC_ROOM_ID ? "P" : roomName(room).slice(0, 1)}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-extrabold text-stone-800">
                            {roomName(room)}
                          </span>
                          <span className="shrink-0 text-[10px] text-stone-400">
                            {latest ? formatTime(latest.created_at) : ""}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-xs text-stone-500">
                          {latest
                            ? latest.sender_id === userId
                              ? `You: ${latest.content || "Attachment"}`
                              : latest.content || "Attachment"
                            : "စကားစတင်ပြောနိုင်ပါပြီ"}
                        </p>
                      </div>
                    </button>
                  );
                })}

                {filteredRooms.length === 0 && (
                  <div className="p-8 text-center text-sm text-stone-400">
                    Chat မတွေ့ပါ။
                  </div>
                )}
              </div>
            </aside>

            <section
              className={`${
                mobileChatOpen ? "flex" : "hidden"
              } min-w-0 flex-1 flex-col bg-[#f8f5f0] md:flex`}
            >
              {activeRoom ? (
                <>
                  <div className="flex h-[72px] shrink-0 items-center gap-3 border-b border-stone-200 bg-white px-3 sm:px-5">
                    <button
                      type="button"
                      onClick={() => setMobileChatOpen(false)}
                      className="rounded-lg px-2 py-2 text-xl text-red-800 hover:bg-red-50 md:hidden"
                      aria-label="Back to chats"
                    >
                      ←
                    </button>

                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-red-800 to-red-600 font-black text-amber-100">
                      {activeRoom.id === PUBLIC_ROOM_ID
                        ? "P"
                        : roomName(activeRoom).slice(0, 1)}
                    </div>

                    <div className="min-w-0 flex-1">
                      <h2 className="truncate text-sm font-black text-stone-800 sm:text-base">
                        {roomName(activeRoom)}
                      </h2>
                      <p className="text-[11px] text-emerald-600">
                        {activeRoom.room_type === "public"
                          ? "Community Room"
                          : "Private Conversation"}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 text-stone-500">
                      <button
                        type="button"
                        title="Search in conversation"
                        onClick={() => {
                          const term = window.prompt("ရှာဖွေလိုသော စာသား");
                          if (term) {
                            const found = messages.find((message) =>
                              (message.content || "")
                                .toLowerCase()
                                .includes(term.toLowerCase())
                            );
                            if (found) {
                              document
                                .getElementById(`message-${found.id}`)
                                ?.scrollIntoView({ behavior: "smooth" });
                            } else {
                              window.alert("စာသားမတွေ့ပါ။");
                            }
                          }
                        }}
                        className="rounded-full p-2 text-lg hover:bg-stone-100"
                      >
                        ⌕
                      </button>
                    </div>
                  </div>

                  <div className="flex-1 space-y-4 overflow-y-auto px-3 py-5 sm:px-6">
                    <div className="mx-auto w-fit rounded-full bg-white/80 px-4 py-2 text-[10px] text-stone-500 shadow-sm">
                      Pyinsara မှ ကြိုဆိုပါတယ်
                    </div>

                    {messages.map((message) => {
                      const mine = message.sender_id === userId;

                      return (
                        <div
                          key={message.id}
                          id={`message-${message.id}`}
                          className={`flex ${
                            mine ? "justify-end" : "justify-start"
                          }`}
                        >
                          <div
                            className={`max-w-[88%] rounded-2xl px-3 py-3 shadow-sm sm:max-w-[75%] ${
                              mine
                                ? "rounded-br-md bg-[#8b1726] text-white"
                                : "rounded-bl-md border border-stone-100 bg-white text-stone-800"
                            }`}
                          >
                            {!mine && (
                              <p className="mb-1 text-[10px] font-bold text-amber-700">
                                Member
                              </p>
                            )}

                            {message.media_path && mediaUrls[message.id] && (
                              <div className="mb-2">
                                {message.media_type === "image" ? (
                                  <a
                                    href={mediaUrls[message.id]}
                                    target="_blank"
                                    rel="noreferrer"
                                  >
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                      src={mediaUrls[message.id]}
                                      alt="Chat attachment"
                                      className="max-h-72 max-w-full rounded-xl object-contain"
                                    />
                                  </a>
                                ) : (
                                  <a
                                    href={mediaUrls[message.id]}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="break-all text-sm underline"
                                  >
                                    📎 {message.content || "ဖိုင်ကြည့်ရန်"}
                                  </a>
                                )}
                              </div>
                            )}

                            {message.content && !message.media_path && (
                              <p className="whitespace-pre-wrap break-words text-sm leading-6">
                                {message.content}
                              </p>
                            )}

                            <div className="mt-2 flex items-center justify-end gap-3">
                              <span
                                className={`text-[10px] ${
                                  mine ? "text-red-200" : "text-stone-400"
                                }`}
                              >
                                {formatTime(message.created_at)}
                              </span>

                              {mine && (
                                <button
                                  type="button"
                                  onClick={() => deleteMessage(message)}
                                  className="text-[10px] text-red-200 hover:text-white"
                                >
                                  ဖျက်
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}

                    {messages.length === 0 && (
                      <div className="py-20 text-center text-sm text-stone-400">
                        <div className="mb-3 text-4xl">💬</div>
                        ဒီစကားဝိုင်းမှာ စာမရှိသေးပါ။
                        <br />
                        ပထမဆုံး နှုတ်ဆက်စကား ပို့လိုက်ပါ။
                      </div>
                    )}

                    <div ref={bottomRef} />
                  </div>

                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      sendMessage();
                    }}
                    className="shrink-0 border-t border-stone-200 bg-white p-3 sm:p-4"
                  >
                    <div className="flex items-end gap-2">
                      <button
                        type="button"
                        disabled={sending}
                        onClick={() => fileRef.current?.click()}
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-amber-100 text-xl text-amber-800 transition hover:bg-amber-200 disabled:opacity-50"
                        title="ဓာတ်ပုံ သို့မဟုတ် ဖိုင်ပို့ရန်"
                      >
                        +
                      </button>

                      <input
                        ref={fileRef}
                        type="file"
                        accept="image/*,.pdf,.doc,.docx"
                        className="hidden"
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          if (file) uploadFile(file);
                          event.target.value = "";
                        }}
                      />

                      <textarea
                        value={content}
                        onChange={(event) => setContent(event.target.value)}
                        onKeyDown={(event) => {
                          if (
                            event.key === "Enter" &&
                            !event.shiftKey
                          ) {
                            event.preventDefault();
                            sendMessage();
                          }
                        }}
                        rows={1}
                        placeholder="Message..."
                        disabled={sending}
                        className="max-h-32 min-h-11 flex-1 resize-y rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm outline-none transition focus:border-amber-400 focus:bg-white"
                      />

                      <button
                        type="submit"
                        disabled={sending || !content.trim()}
                        className="flex h-11 shrink-0 items-center justify-center rounded-2xl bg-[#8b1726] px-4 text-sm font-black text-white shadow-sm transition hover:bg-red-900 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {sending ? "..." : "ပို့မည်"}
                      </button>
                    </div>

                    <p className="mt-2 text-center text-[10px] text-stone-400">
                      Enter ဖြင့် ပို့ရန် · Shift + Enter ဖြင့် စာကြောင်းဆင်းရန်
                    </p>
                  </form>
                </>
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
                  <div className="mb-5 flex h-24 w-24 items-center justify-center rounded-full bg-amber-100 text-5xl">
                    💬
                  </div>
                  <h2 className="text-xl font-black text-red-800">
                    Pyinsara Chat
                  </h2>
                  <p className="mt-2 text-sm text-stone-500">
                    ဘယ်ဘက်မှ Chat တစ်ခုရွေးပြီး စကားပြောနိုင်ပါပြီ။
                  </p>
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
