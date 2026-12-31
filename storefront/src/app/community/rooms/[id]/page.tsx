"use client";

import OwlLoader from "@/components/owl-loader";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import OwlBackground from "@/components/community/owl-background";
import CallPanel from "@/components/community/call-panel";
import OwlReactionBar from "@/components/community/owl-reaction-bar";

type Message = {
  id: string;
  room_id: string;
  sender_id: string;
  message_type: string;
  content: string | null;
  is_deleted: boolean;
  is_edited: boolean;
  reply_to: string | null;
  media_path: string | null;
  media_name: string | null;
  media_mime: string | null;
  media_size: number | null;
  created_at: string;
};

type Room = {
  id: string;
  room_type: string;
  title: string | null;
  created_by: string;
};

function parseSharedLocation(content: string | null): { latitude: number; longitude: number } | null {
  try {
    const value = JSON.parse(content || "{}");
    if (typeof value.latitude === "number" && typeof value.longitude === "number") {
      return value;
    }
  } catch {}
  return null;
}

export default function ChatRoomPage() {
  const params = useParams<{ id: string }>();
  const roomId = params.id;

  const [userId, setUserId] = useState("");
  const [room, setRoom] = useState<Room | null>(null);
  const [headerName, setHeaderName] = useState("");
  const [headerAvatar, setHeaderAvatar] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [senderNames, setSenderNames] = useState<Record<string, string>>({});
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [viewerImage, setViewerImage] = useState("");
  const [showScrollButton, setShowScrollButton] = useState(false);
  const scrollRef = useRef<HTMLElement>(null);
  const nearBottomRef = useRef(true);
  const firstLoadRef = useRef(true);
  const [mediaUrls, setMediaUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;

    async function loadMediaUrls() {
      const entries = await Promise.all(
        messages
          .filter((message) => message.media_path && !message.is_deleted)
          .map(async (message) => {
            const { data } = await supabase.storage
              .from("py-community-media")
              .createSignedUrl(message.media_path!, 3600);

            return [message.id, data?.signedUrl || ""] as const;
          })
      );

      if (active) setMediaUrls(Object.fromEntries(entries));
    }

    void loadMediaUrls();

    return () => {
      active = false;
    };
  }, [messages]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const documentInputRef = useRef<HTMLInputElement>(null);
  const [attachmentMenuOpen, setAttachmentMenuOpen] = useState(false);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [menuMessageId, setMenuMessageId] = useState("");

  function startMessagePress(messageId: string) {
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
    longPressTimer.current = setTimeout(() => {
      setMenuMessageId(messageId);
    }, 500);
  }

  function stopMessagePress() {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  }

  const loadRoom = useCallback(async () => {
    const { data: auth } = await supabase.auth.getUser();

    if (!auth.user) {
      window.location.href = "/login";
      return;
    }

    setUserId(auth.user.id);

    const { data: membership, error: memberError } = await supabase
      .from("py_community_members")
      .select("room_id")
      .eq("room_id", roomId)
      .eq("user_id", auth.user.id)
      .maybeSingle();

    if (memberError || !membership) {
      setError("ဒီ Chat ခန်းကို ဝင်ခွင့်မရှိပါ။");
      setLoading(false);
      return;
    }

    const { data: roomData, error: roomError } = await supabase
      .from("py_community_rooms")
      .select("id,room_type,title,created_by")
      .eq("id", roomId)
      .eq("is_active", true)
      .single();

    if (roomError || !roomData) {
      setError("Chat ခန်းကို ရယူမရပါ။");
      setLoading(false);
      return;
    }

    setRoom(roomData as Room);

    if (roomData.room_type === "direct") {
      const { data: members } = await supabase
        .from("py_community_members")
        .select("user_id")
        .eq("room_id", roomId);

      const otherId = (members || []).find(
        (member) => member.user_id !== auth.user!.id
      )?.user_id;

      if (otherId) {
        const { data: profileData, error: profileError } = await supabase.rpc(
          "py_community_lookup_qr_user",
          { p_qr: `pyinsara:user:${otherId}` }
        );

        const profile = Array.isArray(profileData)
          ? profileData[0]
          : profileData;

        setHeaderName(
          profile?.full_name ||
          profile?.username ||
          (profileError ? "တိုက်ရိုက်စကားပြော" : "အမည်မရှိ")
        );
        if (profile?.avatar_path) {
          const { data: avatarData } = await supabase.storage
            .from("py-community-media")
            .createSignedUrl(profile.avatar_path, 3600);
          setHeaderAvatar(avatarData?.signedUrl || "");
        } else {
          setHeaderAvatar("");
        }
      }
    } else {
      setHeaderName(roomData.title || "Group Chat");

      const { data: groupMembers } = await supabase
        .from("py_community_members")
        .select("user_id")
        .eq("room_id", roomId);

      const memberIds = (groupMembers || []).map((member) => member.user_id);
      if (memberIds.length) {
        const { data: memberProfiles } = await supabase
          .from("profiles")
          .select("id,full_name,username")
          .in("id", memberIds);

        setSenderNames(
          Object.fromEntries(
            (memberProfiles || []).map((profile) => [
              profile.id,
              profile.full_name || profile.username || "အမည်မရှိ",
            ])
          )
        );
      }
    }

    const { data: messageData, error: messageError } = await supabase
      .from("py_community_messages")
      .select("id,room_id,sender_id,message_type,content,is_deleted,is_edited,reply_to,media_path,media_name,media_mime,media_size,created_at")
      .eq("room_id", roomId)
      .order("created_at", { ascending: false })
      .limit(300);

    if (messageError) {
      setError("စာများ ရယူမရပါ။ " + messageError.message);
    } else {
      const latest = ((messageData || []) as Message[]).slice().reverse();
      setHasOlder(latest.length === 300);
      // Realtime reload တွင် load-older ဖြင့် ယူထားသော အဟောင်းများ မပျောက်စေရန် ပေါင်းစပ်သည်။
      setMessages((previous) => {
        const latestIds = new Set(latest.map((message) => message.id));
        const older = previous.filter((message) => !latestIds.has(message.id));
        return [...older, ...latest].sort((a, b) =>
          a.created_at.localeCompare(b.created_at)
        );
      });
    }

    setLoading(false);
  }, [roomId]);

  async function loadOlderMessages() {
    const oldest = messages[0];
    if (!oldest || loadingOlder) return;

    setLoadingOlder(true);
    const container = scrollRef.current;
    const previousHeight = container?.scrollHeight || 0;
    const previousTop = container?.scrollTop || 0;

    const { data, error: olderError } = await supabase
      .from("py_community_messages")
      .select("id,room_id,sender_id,message_type,content,is_deleted,is_edited,reply_to,media_path,media_name,media_mime,media_size,created_at")
      .eq("room_id", roomId)
      .lt("created_at", oldest.created_at)
      .order("created_at", { ascending: false })
      .limit(300);

    if (olderError) {
      setError("အဟောင်းစာများ ရယူမရပါ။ " + olderError.message);
    } else {
      const older = ((data || []) as Message[]).slice().reverse();
      setHasOlder(older.length === 300);
      setMessages((previous) => {
        const existingIds = new Set(previous.map((message) => message.id));
        return [
          ...older.filter((message) => !existingIds.has(message.id)),
          ...previous,
        ];
      });
      requestAnimationFrame(() => {
        if (container) {
          container.scrollTop =
            container.scrollHeight - previousHeight + previousTop;
        }
      });
    }

    setLoadingOlder(false);
  }

  function handleScroll() {
    const container = scrollRef.current;
    if (!container) return;
    const nearBottom =
      container.scrollHeight - container.scrollTop - container.clientHeight < 200;
    nearBottomRef.current = nearBottom;
    setShowScrollButton(!nearBottom);
  }

  function scrollToLatest() {
    nearBottomRef.current = true;
    setShowScrollButton(false);
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }

  useEffect(() => {
    const refreshFromRealtime = () => { void loadRoom(); };
    window.addEventListener("pyinsara:data-changed", refreshFromRealtime);
    return () => window.removeEventListener("pyinsara:data-changed", refreshFromRealtime);
  }, [loadRoom]);

  useEffect(() => {
    loadRoom();

    const channel = supabase
      .channel(`py-room-${roomId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "py_community_messages",
          filter: `room_id=eq.${roomId}`,
        },
        () => loadRoom()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadRoom, roomId]);

  useEffect(() => {
    if (firstLoadRef.current && messages.length) {
      firstLoadRef.current = false;
      bottomRef.current?.scrollIntoView();
    } else if (nearBottomRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages]);

  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);

  async function sendMessage(e: React.FormEvent) {
    e.preventDefault();

    const content = draft.trim();
    if (!content || !userId || sending) return;

    setSending(true);
    setError("");

    const { error: sendError } = await supabase
      .from("py_community_messages")
      .insert({
        room_id: roomId,
        sender_id: userId,
        message_type: "text",
        content,
        reply_to: replyTo?.id || null,
      });

    if (sendError) {
      setError("စာပို့မရပါ။ " + sendError.message);
    } else {
      setDraft("");
      setReplyTo(null);
      await loadRoom();
    }

    setSending(false);
  }

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [uploading, setUploading] = useState(false);

  function selectFile(file: File | null) {
    if (!file) return;

    if (file.size > 50 * 1024 * 1024) {
      setError("ဖိုင်အရွယ်အစား 50MB ထက် မကျော်ရပါ။");
      return;
    }

    setError("");
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  }

  async function sendFile(file: File) {
    if (!file || !userId || uploading) return;

    if (file.size > 50 * 1024 * 1024) {
      setError("ဖိုင်အရွယ်အစား 50MB ထက် မကျော်ရပါ။");
      return;
    }

    setUploading(true);
    setError("");

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `${roomId}/${userId}/${crypto.randomUUID()}-${safeName}`;

    const { error: uploadError } = await supabase.storage
      .from("py-community-media")
      .upload(path, file, {
        contentType: file.type,
        upsert: false,
      });

    if (uploadError) {
      setError("ဖိုင်တင်မရပါ။ " + uploadError.message);
      setUploading(false);
      return;
    }

    const kind = file.type.startsWith("image/")
      ? "image"
      : file.type.startsWith("video/")
        ? "video"
        : file.type.startsWith("audio/")
          ? "audio"
          : "file";

    const { error: messageError } = await supabase
      .from("py_community_messages")
      .insert({
        room_id: roomId,
        sender_id: userId,
        message_type: kind,
        content: file.name,
        media_path: path,
        media_name: file.name,
        media_mime: file.type,
        media_size: file.size,
        reply_to: replyTo?.id || null,
      });

    if (messageError) {
      setError("ဖိုင်တင်ပြီးပါပြီ။ Message မသိမ်းနိုင်ပါ။ " + messageError.message);
    } else {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl("");
      setSelectedFile(null);
      setReplyTo(null);
      await loadRoom();
    }

    setUploading(false);
  }

  async function shareLocation() {
    setAttachmentMenuOpen(false);

    if (!navigator.geolocation) {
      setError("ဒီဖုန်း Browser မှာ Location အသုံးမပြုနိုင်ပါ။");
      return;
    }

    setError("");

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        const { error: sendError } = await supabase
          .from("py_community_messages")
          .insert({
            room_id: roomId,
            sender_id: userId,
            message_type: "location",
            content: JSON.stringify({ latitude, longitude }),
            reply_to: replyTo?.id || null,
          });

        if (sendError) {
          setError("Location မပို့နိုင်ပါ။ " + sendError.message);
        } else {
          setReplyTo(null);
          await loadRoom();
        }
      },
      (geoError) => {
        setError(
          geoError.code === 1
            ? "Location ခွင့်ပြုချက် မရပါ။ ဖုန်း Settings မှ ခွင့်ပြုပေးပါ။"
            : "လက်ရှိ Location ကို ရယူမရပါ။ ထပ်ကြိုးစားပါ။"
        );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  }

  async function shareContact() {
    setAttachmentMenuOpen(false);
    const term = window.prompt("မျှဝေမည့်သူ၏ အမည် သို့မဟုတ် Username ကို ရိုက်ထည့်ပါ။");
    if (!term?.trim()) return;

    const query = term.trim();
    const [{ data: byUsername }, { data: byName }] = await Promise.all([
      supabase.from("profiles").select("id,full_name,username").ilike("username", `%${query}%`).limit(10),
      supabase.from("profiles").select("id,full_name,username").ilike("full_name", `%${query}%`).limit(10),
    ]);

    const matches = Array.from(
      new Map([...(byUsername || []), ...(byName || [])].map((profile) => [profile.id, profile])).values()
    ).filter((profile) => profile.id !== userId);

    if (!matches.length) {
      setError("ရှာဖွေထားသော Contact ကို မတွေ့ပါ။");
      return;
    }

    const choices = matches
      .map((profile, index) => `${index + 1}. ${profile.full_name || profile.username || "အမည်မရှိ"}${profile.username ? ` (@${profile.username})` : ""}`)
      .join("\n");
    const answer = window.prompt(`မျှဝေမည့် Contact နံပါတ်ကို ရွေးပါ။\n${choices}`);
    if (!answer) return;

    const index = Number(answer) - 1;
    if (!Number.isInteger(index) || index < 0 || index >= matches.length) {
      setError("Contact နံပါတ် မှားယွင်းနေပါတယ်။");
      return;
    }

    const profile = matches[index];
    const { error: sendError } = await supabase.from("py_community_messages").insert({
      room_id: roomId,
      sender_id: userId,
      message_type: "contact",
      content: JSON.stringify({
        full_name: profile.full_name || "",
        username: profile.username || "",
      }),
      reply_to: replyTo?.id || null,
    });

    if (sendError) setError("Contact မမျှဝေနိုင်ပါ။ " + sendError.message);
    else { setReplyTo(null); await loadRoom(); }
  }

  async function shareArticle() {
    setAttachmentMenuOpen(false);
    const rawUrl = window.prompt("မျှဝေမည့် Article / Website URL ကို ထည့်ပါ။");
    if (!rawUrl?.trim()) return;

    let url: URL;
    try {
      url = new URL(rawUrl.trim());
      if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error();
    } catch {
      setError("မှန်ကန်သော http သို့မဟုတ် https URL ထည့်ပါ။");
      return;
    }

    const title = window.prompt("Article ခေါင်းစဉ် (မထည့်လည်းရပါတယ်)") || url.hostname;
    const { error: sendError } = await supabase.from("py_community_messages").insert({
      room_id: roomId,
      sender_id: userId,
      message_type: "article",
      content: JSON.stringify({ url: url.toString(), title: title.trim() || url.hostname }),
      reply_to: replyTo?.id || null,
    });

    if (sendError) setError("Article မမျှဝေနိုင်ပါ။ " + sendError.message);
    else { setReplyTo(null); await loadRoom(); }
  }

  const [editingId, setEditingId] = useState("");
  const [editDraft, setEditDraft] = useState("");
  const [replyTo, setReplyTo] = useState<Message | null>(null);

  async function saveEdit(messageId: string) {
    const content = editDraft.trim();
    if (!content) return;

    const { error } = await supabase
      .from("py_community_messages")
      .update({ content, is_edited: true })
      .eq("id", messageId)
      .eq("sender_id", userId)
      .eq("room_id", roomId);

    if (error) {
      setError("စာပြင်မရပါ။ " + error.message);
      return;
    }

    setEditingId("");
    setEditDraft("");
    await loadRoom();
  }

  async function deleteMessage(messageId: string) {
    if (!window.confirm("ဒီစာကို ဖျက်မှာ သေချာပါသလား။")) return;

    const { error } = await supabase
      .from("py_community_messages")
      .update({ is_deleted: true, content: null })
      .eq("id", messageId)
      .eq("sender_id", userId)
      .eq("room_id", roomId);

    if (error) {
      setError("စာဖျက်မရပါ။ " + error.message);
      return;
    }

    await loadRoom();
  }

  async function copyMessage(message: Message) {
    const text = message.content || "";
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
    }
    setMenuMessageId("");
  }

  function dateSeparatorLabel(value: string) {
    const date = new Date(value);
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);
    const sameDay = (a: Date, b: Date) =>
      a.getFullYear() === b.getFullYear() &&
      a.getMonth() === b.getMonth() &&
      a.getDate() === b.getDate();
    if (sameDay(date, today)) return "ယနေ့";
    if (sameDay(date, yesterday)) return "မနေ့က";
    return date.toLocaleDateString("my-MM", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  }

  function formatMessageTime(value: string) {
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

  if (!room) {
    return (
      <main className="min-h-screen bg-[#fffaf5] p-6">
        <Link href="/community" className="text-[#791e30]">
          ← Community သို့ပြန်ရန်
        </Link>
        <p className="mt-6 rounded-xl bg-red-50 p-4 text-red-700">
          {error || "Chat ခန်း မတွေ့ပါ။"}
        </p>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen flex-col bg-[#fffaf5] text-[#302326]">
      <header className="sticky top-0 z-20 flex items-center gap-2 bg-[#791e30] px-3 py-3 text-white shadow">
        <Link
          href="/community"
          className="rounded-lg border border-white/30 px-3 py-2"
        >
          ←
        </Link>

        <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#e2c17d] bg-white/15 text-xl text-[#e2c17d]">
          {room.room_type === "direct" && headerAvatar
            ? <img src={headerAvatar} alt={headerName} className="h-full w-full object-cover" />
            : room.room_type === "group" ? "👥" : "🦉"}
        </div>

        <div className="min-w-0 flex-1">
          <h1 className="whitespace-normal break-words text-sm font-bold leading-tight">
            {room.room_type === "direct"
              ? headerName || "တိုက်ရိုက်စကားပြော"
              : room.title || "Group Chat"}
          </h1>
          <p className="text-xs text-[#f2dcae]">
            {room.room_type === "group" ? "Group Chat" : "Private Chat"}
          </p>
        </div>
        {userId && room.room_type === "direct" && (
          <CallPanel
            roomId={roomId}
            userId={userId}
            roomType={room.room_type}
            inline
          />
        )}
      </header>

      <section
        ref={scrollRef}
        onScroll={handleScroll}
        className="relative isolate mx-auto w-full max-w-2xl flex-1 overflow-y-auto px-3 py-5"
      >
        <OwlBackground />
        <div className="relative z-10 space-y-3">
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {hasOlder && messages.length > 0 && (
          <div className="text-center">
            <button
              type="button"
              disabled={loadingOlder}
              onClick={() => void loadOlderMessages()}
              className="rounded-full border border-[#b99558] bg-white px-4 py-2 text-xs font-bold text-[#791e30] disabled:opacity-50"
            >
              {loadingOlder ? "ယူနေသည်..." : "↑ အဟောင်းစာများ ကြည့်ရန်"}
            </button>
          </div>
        )}

        {messages.length === 0 && (
          <div className="py-16 text-center">
            <div className="text-4xl">🦉</div>
            <p className="mt-3 font-bold text-[#791e30]">
              စကားစတင်ပြောဆိုလိုက်ပါ
            </p>
          </div>
        )}

        {messages.map((message, index) => {
          const mine = message.sender_id === userId;
          const previous = messages[index - 1];
          const showDateSeparator =
            !previous ||
            new Date(previous.created_at).toDateString() !==
              new Date(message.created_at).toDateString();

          return (
            <Fragment key={message.id}>
            {showDateSeparator && (
              <div className="py-1 text-center">
                <span className="rounded-full bg-[#eadcc8] px-3 py-1 text-[11px] font-bold text-[#791e30]">
                  {dateSeparatorLabel(message.created_at)}
                </span>
              </div>
            )}
            <div
              className={`flex items-center gap-1.5 ${mine ? "justify-end" : "justify-start"}`}
              onPointerDown={() => startMessagePress(message.id)}
              onPointerUp={stopMessagePress}
              onPointerLeave={stopMessagePress}
              onPointerCancel={stopMessagePress}
              onContextMenu={(event) => {
                event.preventDefault();
                setMenuMessageId(message.id);
              }}
            >
              {mine && !message.is_deleted && userId && (
                <OwlReactionBar targetId={message.id} targetType="message" userId={userId} />
              )}
              <div
                className={`max-w-[calc(100%-3.5rem)] rounded-2xl px-4 py-3 shadow-sm ${
                  mine
                    ? "rounded-br-sm bg-[#791e30] text-white"
                    : "rounded-bl-sm border border-[#eadcc8] bg-white text-[#302326]"
                }`}
              >
                {room.room_type === "group" && !mine && (
                  <p className="mb-1 text-xs font-bold text-[#b99558]">
                    {senderNames[message.sender_id] || "အမည်မရှိ"}
                  </p>
                )}

                {message.reply_to && (
                  <div className="mb-2 rounded-lg bg-black/10 px-2 py-1 text-xs">
                    {messages.find((m) => m.id === message.reply_to)?.content || "ပြန်စာ"}
                  </div>
                )}

                {!message.is_deleted && message.media_path && mediaUrls[message.id] && (
                  <div className="mb-3 max-w-full overflow-hidden rounded-xl">
                    {message.message_type === "image" && (
                      <button
                        type="button"
                        onClick={() => setViewerImage(mediaUrls[message.id])}
                        className="block"
                      >
                        <img
                          src={mediaUrls[message.id]}
                          alt={message.media_name || "ဓာတ်ပုံ"}
                          className="max-h-80 w-auto max-w-full rounded-xl object-contain"
                        />
                      </button>
                    )}

                    {message.message_type === "video" && (
                      <video
                        src={mediaUrls[message.id]}
                        controls
                        playsInline
                        className="max-h-80 w-full rounded-xl"
                      />
                    )}

                    {message.message_type === "audio" && (
                      <audio
                        src={mediaUrls[message.id]}
                        controls
                        className="w-full"
                      />
                    )}

                    {message.message_type === "file" && (
                      <a
                        href={mediaUrls[message.id]}
                        target="_blank"
                        rel="noreferrer"
                        className="block rounded-xl border border-[#b99558] bg-[#fffaf5] p-3 font-semibold text-[#791e30]"
                      >
                        📄 {message.media_name || "ဖိုင်ဖွင့်ရန်"}
                      </a>
                    )}
                  </div>
                )}

                {editingId === message.id ? (
                  <div className="space-y-2">
                    <textarea
                      value={editDraft}
                      onChange={(e) => setEditDraft(e.target.value)}
                      className="w-full rounded-lg bg-white p-2 text-sm text-[#302326]"
                    />
                    <div className="flex gap-2">
                      <button onClick={() => saveEdit(message.id)} className="text-xs font-bold">
                        သိမ်းမည်
                      </button>
                      <button onClick={() => setEditingId("")} className="text-xs">
                        ပယ်ဖျက်
                      </button>
                    </div>
                  </div>
                ) : message.is_deleted ? (
                  <p className="whitespace-pre-wrap break-words text-sm">
                    ဤမက်ဆေ့ကို ဖျက်လိုက်သည်
                  </p>
                ) : message.message_type === "text" ? (
                  <p className="whitespace-pre-wrap break-words text-sm">
                    {message.content}
                  </p>
                ) : message.message_type === "location" ? (
                  (() => {
                    const location = parseSharedLocation(message.content);
                    return location ? (
                      <a
                        href={`https://www.google.com/maps?q=${location.latitude},${location.longitude}`}
                        target="_blank"
                        rel="noreferrer"
                        className="block rounded-xl border border-[#b99558] bg-[#fffaf5] p-3 text-sm font-bold text-[#791e30]"
                      >
                        📍 တည်နေရာကို ကြည့်ရန်
                        <span className="mt-1 block text-xs font-normal text-stone-500">
                          Google Maps ဖြင့် ဖွင့်ပါ
                        </span>
                      </a>
                    ) : null;
                  })()                ) : message.message_type === "contact" ? (
                  (() => {
                    try {
                      const contact = JSON.parse(message.content || "{}");
                      return (
                        <div className="rounded-xl border border-[#b99558] bg-[#fffaf5] p-3 text-sm text-[#791e30]">
                          <p className="font-bold">👤 Contact မျှဝေထားသည်</p>
                          <p className="mt-1 font-semibold">{contact.full_name || "အမည်မရှိ"}</p>
                          {contact.username && <p className="text-xs text-stone-500">@{contact.username}</p>}
                        </div>
                      );
                    } catch { return null; }
                  })()
                ) : message.message_type === "article" ? (
                  (() => {
                    try {
                      const article = JSON.parse(message.content || "{}");
                      return article.url ? (
                        <a
                          href={article.url}
                          target="_blank"
                          rel="noreferrer"
                          className="block rounded-xl border border-[#b99558] bg-[#fffaf5] p-3 text-sm text-[#791e30]"
                        >
                          <p className="font-bold">📰 {article.title || "Article ဖွင့်ရန်"}</p>
                          <p className="mt-1 break-all text-xs text-stone-500">{article.url}</p>
                          <p className="mt-2 text-xs font-bold">ဖတ်ရှုရန် ↗</p>
                        </a>
                      ) : null;
                    } catch { return null; }
                  })()
                ) : null}

                <div
                  className={`mt-2 flex justify-end text-[10px] ${
                    mine ? "text-[#f2dcae]" : "text-stone-400"
                  }`}
                >
                  <span>
                    {message.is_edited && !message.is_deleted
                      ? "ပြင်ထားသည် · "
                      : ""}
                    {formatMessageTime(message.created_at)}
                  </span>
                </div>

                {menuMessageId === message.id && !message.is_deleted && (
                  <div className="mt-2 flex flex-wrap justify-end gap-2 rounded-xl border border-[#b99558]/40 bg-[#fffaf5] p-2 text-xs text-[#791e30]">
                    <button
                      type="button"
                      onClick={() => {
                        setReplyTo(message);
                        setMenuMessageId("");
                      }}
                      className="rounded-lg bg-white px-3 py-2 font-bold"
                    >
                      Reply
                    </button>
                    {message.message_type === "text" && message.content && (
                      <button
                        type="button"
                        onClick={() => void copyMessage(message)}
                        className="rounded-lg bg-white px-3 py-2 font-bold"
                      >
                        ကူးယူရန်
                      </button>
                    )}
                    {mine && (
                      <>
                        {message.message_type === "text" && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(message.id);
                            setEditDraft(message.content || "");
                            setMenuMessageId("");
                          }}
                          className="rounded-lg bg-white px-3 py-2 font-bold"
                        >
                          Edit
                        </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setMenuMessageId("");
                            void deleteMessage(message.id);
                          }}
                          className="rounded-lg bg-red-50 px-3 py-2 font-bold text-red-700"
                        >
                          Delete
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => setMenuMessageId("")}
                      className="rounded-lg bg-stone-100 px-3 py-2"
                    >
                      ✕
                    </button>
                  </div>
                )}
              </div>
              {!mine && !message.is_deleted && userId && (
                <OwlReactionBar targetId={message.id} targetType="message" userId={userId} />
              )}
            </div>
            </Fragment>
          );
        })}

        <div ref={bottomRef} />
        </div>
      </section>

      {showScrollButton && (
        <button
          type="button"
          onClick={scrollToLatest}
          aria-label="နောက်ဆုံးစာသို့ သွားရန်"
          className="fixed bottom-28 right-4 z-30 flex h-11 w-11 items-center justify-center rounded-full border border-[#b99558] bg-white text-lg font-bold text-[#791e30] shadow-lg"
        >
          ↓
        </button>
      )}

      {viewerImage && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/90 p-4"
          onClick={() => setViewerImage("")}
        >
          <button
            type="button"
            aria-label="ပိတ်ရန်"
            className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-xl text-white"
            onClick={() => setViewerImage("")}
          >
            ✕
          </button>
          <img
            src={viewerImage}
            alt="ဓာတ်ပုံ"
            className="max-h-full max-w-full object-contain"
          />
        </div>
      )}

      <footer className="sticky bottom-0 border-t border-[#eadcc8] bg-white p-3">
        {selectedFile && (
          <div className="mx-auto mb-3 w-full max-w-2xl rounded-2xl border border-[#b99558] bg-[#fffaf5] p-3">
            <div className="mb-2 flex items-center justify-between">
              <p className="font-bold text-[#791e30]">မပို့ခင် Preview</p>
              <button
                type="button"
                onClick={() => {
                  if (previewUrl) URL.revokeObjectURL(previewUrl);
                  setSelectedFile(null);
                  setPreviewUrl("");
                }}
                className="rounded-lg px-3 py-1 text-stone-600"
              >
                ✕ ပယ်ဖျက်
              </button>
            </div>

            {selectedFile.type.startsWith("image/") && (
              <img src={previewUrl} alt="Image preview" className="max-h-64 w-auto rounded-xl object-contain" />
            )}

            {selectedFile.type.startsWith("video/") && (
              <video src={previewUrl} controls className="max-h-64 w-full rounded-xl" />
            )}

            {selectedFile.type.startsWith("audio/") && (
              <audio src={previewUrl} controls className="w-full" />
            )}

            {selectedFile.type === "application/pdf" && (
              <a href={previewUrl} target="_blank" rel="noreferrer" className="font-semibold text-[#791e30] underline">
                PDF ကို ကြည့်ရန်
              </a>
            )}

            <p className="mt-2 truncate text-sm text-stone-600">
              {selectedFile.name}
            </p>
            <button
              type="button"
              disabled={uploading}
              onClick={() => void sendFile(selectedFile)}
              className="mt-3 w-full rounded-xl bg-[#791e30] px-4 py-3 font-bold text-white disabled:opacity-50"
            >
              {uploading ? "ပို့နေသည်..." : "ဖိုင်ပို့မည်"}
            </button>
          </div>
        )}

        <form
          onSubmit={sendMessage}
          className="mx-auto flex max-w-2xl flex-col gap-2"
        >
          {replyTo && (
            <div className="flex items-center justify-between rounded-xl border-l-4 border-[#b99558] bg-[#fffaf5] px-3 py-2">
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#791e30]">
                  Reply ပြန်မည့်စာ
                </p>
                <p className="truncate text-sm text-stone-600">
                  {replyTo.content || "ဖျက်ထားသောစာ"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReplyTo(null)}
                className="px-2 text-stone-500"
              >
                ✕
              </button>
            </div>
          )}

          <div className="flex items-end gap-2">
          <input
            ref={galleryInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              selectFile(e.target.files?.[0] || null);
              e.currentTarget.value = "";
              setAttachmentMenuOpen(false);
            }}
          />
          <input
            ref={videoInputRef}
            type="file"
            accept="video/*"
            className="hidden"
            onChange={(e) => {
              selectFile(e.target.files?.[0] || null);
              e.currentTarget.value = "";
              setAttachmentMenuOpen(false);
            }}
          />
          <input
            ref={documentInputRef}
            type="file"
            accept="application/pdf,audio/*"
            className="hidden"
            onChange={(e) => {
              selectFile(e.target.files?.[0] || null);
              e.currentTarget.value = "";
              setAttachmentMenuOpen(false);
            }}
          />

          <div className="relative shrink-0">
            {attachmentMenuOpen && (
              <div className="absolute bottom-full left-0 z-30 mb-2 w-48 overflow-hidden rounded-2xl border border-[#e7d7b8] bg-white shadow-xl">
                <button
                  type="button"
                  onClick={() => void shareLocation()}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-bold text-[#791e30] hover:bg-[#fff5e8]"
                >
                  <span className="text-xl">📍</span>
                  Location
                  <span className="ml-auto text-xs text-stone-400">တည်နေရာ</span>
                </button>
                <div className="h-px bg-[#eadcc8]" />
                <button
                  type="button"
                  onClick={() => void shareContact()}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-bold text-[#791e30] hover:bg-[#fff5e8]"
                >
                  <span className="text-xl">👤</span>
                  Contact
                  <span className="ml-auto text-xs text-stone-400">အဆက်အသွယ်</span>
                </button>
                <div className="h-px bg-[#eadcc8]" />
                <button
                  type="button"
                  onClick={() => void shareArticle()}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-bold text-[#791e30] hover:bg-[#fff5e8]"
                >
                  <span className="text-xl">📰</span>
                  Article
                  <span className="ml-auto text-xs text-stone-400">ဆောင်းပါးလင့်ခ်</span>
                </button>
                <div className="h-px bg-[#eadcc8]" />
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-bold text-[#791e30] hover:bg-[#fff5e8]"
                >
                  <span className="text-xl">🖼️</span>
                  Gallery
                  <span className="ml-auto text-xs text-stone-400">ဓာတ်ပုံ</span>
                </button>
                <div className="h-px bg-[#eadcc8]" />
                <button
                  type="button"
                  onClick={() => videoInputRef.current?.click()}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-bold text-[#791e30] hover:bg-[#fff5e8]"
                >
                  <span className="text-xl">🎬</span>
                  Video
                  <span className="ml-auto text-xs text-stone-400">ဗီဒီယို</span>
                </button>
                <div className="h-px bg-[#eadcc8]" />
                <button
                  type="button"
                  onClick={() => documentInputRef.current?.click()}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-bold text-[#791e30] hover:bg-[#fff5e8]"
                >
                  <span className="text-xl">📎</span>
                  File
                  <span className="ml-auto text-xs text-stone-400">PDF / Audio</span>
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setAttachmentMenuOpen((open) => !open)}
              aria-label="Attachment menu"
              aria-expanded={attachmentMenuOpen}
              className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#b99558] text-2xl font-bold text-[#791e30]"
            >
              {attachmentMenuOpen ? "×" : "＋"}
            </button>
          </div>
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="စာရေးပါ..."
            rows={1}
            maxLength={5000}
            className="max-h-32 min-h-12 flex-1 resize-y rounded-2xl border border-[#eadcc8] bg-[#fffaf5] px-4 py-3 text-sm outline-none focus:border-[#b99558]"
          />

          <button
            type="submit"
            disabled={!draft.trim() || sending}
            className="h-12 rounded-2xl bg-[#791e30] px-5 font-bold text-[#e2c17d] disabled:opacity-40"
          >
            {sending ? "..." : "ပို့မည်"}
          </button>
          </div>
        </form>
      </footer>
    </main>
  );
}
