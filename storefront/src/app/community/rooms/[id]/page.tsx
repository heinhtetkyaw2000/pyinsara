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
  is_pinned?: boolean;
  is_starred?: boolean;
};

type ForwardRoom = { id: string; room_type: string; title: string | null };
const EMOJIS = ["😀","😂","🥰","😍","😎","🤔","😢","😭","😡","👍","👎","🙏","👏","🔥","❤️","💯","🎉","🦉","🌙","☀️","🍚","☕","🚗","🏠","📱","💰","✅","❌","⭐","📌"];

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
  const [otherLastReadAt, setOtherLastReadAt] = useState<string | null>(null);
  const [partnerId, setPartnerId] = useState("");
  const [roomMuted, setRoomMuted] = useState(false);
  const [onlineUserIds, setOnlineUserIds] = useState<string[]>([]);
  const [typingUserIds, setTypingUserIds] = useState<string[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [highlightId, setHighlightId] = useState("");
  const [forwardMessage, setForwardMessage] = useState<Message | null>(null);
  const [forwardRooms, setForwardRooms] = useState<ForwardRoom[]>([]);
  const [pinnedMessage, setPinnedMessage] = useState<Message | null>(null);
  const [forwardLoading, setForwardLoading] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const presenceChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTypingTrackRef = useRef(0);
  const lastMarkReadRef = useRef(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordStreamRef = useRef<MediaStream | null>(null);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordActionRef = useRef<"send" | "cancel">("cancel");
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
      .select("room_id,is_muted")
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
    setRoomMuted(!!(membership as { is_muted?: boolean }).is_muted);

    // Phase 1 columns may not exist in live DB yet: separate tolerant queries.
    try {
      const { data: readRows, error: readError } = await supabase
        .from("py_community_members")
        .select("user_id,last_read_at")
        .eq("room_id", roomId);
      if (!readError && readRows) {
        const others = readRows
          .filter((row: any) => row.user_id !== auth.user!.id && row.last_read_at)
          .map((row: any) => row.last_read_at as string)
          .sort();
        setOtherLastReadAt(others.length ? others[others.length - 1] : null);
      }
    } catch {}
    if (Date.now() - lastMarkReadRef.current > 1000) {
      lastMarkReadRef.current = Date.now();
      try {
        await supabase
          .from("py_community_members")
          .update({ last_read_at: new Date().toISOString() })
          .eq("room_id", roomId)
          .eq("user_id", auth.user.id);
      } catch {}
    }

    if (roomData.room_type === "direct") {
      const { data: members } = await supabase
        .from("py_community_members")
        .select("user_id")
        .eq("room_id", roomId);

      const otherId = (members || []).find(
        (member) => member.user_id !== auth.user!.id
      )?.user_id;

      setPartnerId(otherId || "");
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

    try {
      const { data: flagRows, error: flagError } = await supabase
        .from("py_community_messages")
        .select("id,is_pinned,is_starred")
        .eq("room_id", roomId)
        .or("is_pinned.eq.true,is_starred.eq.true")
        .limit(500);
      if (!flagError && flagRows) {
        const flags = new Map(flagRows.map((row: any) => [row.id, row]));
        setMessages((previous) =>
          previous.map((message) => ({
            ...message,
            is_pinned: !!flags.get(message.id)?.is_pinned,
            is_starred: !!flags.get(message.id)?.is_starred,
          }))
        );
      }
    } catch {}
    try {
      const { data: pinnedRows, error: pinnedError } = await supabase
        .from("py_community_messages")
        .select("id,room_id,sender_id,message_type,content,is_deleted,is_edited,reply_to,media_path,media_name,media_mime,media_size,created_at,is_pinned,is_starred")
        .eq("room_id", roomId)
        .eq("is_pinned", true)
        .eq("is_deleted", false)
        .order("created_at", { ascending: false })
        .limit(1);
      if (!pinnedError) setPinnedMessage((pinnedRows?.[0] as Message) || null);
    } catch {}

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
    if (!userId) return;
    const channel = supabase.channel(`py-room-presence-${roomId}`, {
      config: { presence: { key: userId } },
    });
    presenceChannelRef.current = channel;
    channel
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState() as Record<string, any[]>;
        const online: string[] = [];
        const typing: string[] = [];
        Object.values(state).flat().forEach((entry: any) => {
          if (!entry?.user_id || entry.user_id === userId) return;
          if (!online.includes(entry.user_id)) online.push(entry.user_id);
          if (entry.typing && !typing.includes(entry.user_id)) typing.push(entry.user_id);
        });
        setOnlineUserIds(online);
        setTypingUserIds(typing);
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          await channel.track({ user_id: userId, typing: false, online_at: new Date().toISOString() });
        }
      });
    return () => {
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      presenceChannelRef.current = null;
      void channel.untrack().catch(() => {});
      void supabase.removeChannel(channel);
    };
  }, [roomId, userId]);

  function notifyTyping() {
    const channel = presenceChannelRef.current;
    if (!channel || !userId) return;
    const now = Date.now();
    if (now - lastTypingTrackRef.current > 1500) {
      lastTypingTrackRef.current = now;
      void channel.track({ user_id: userId, typing: true, online_at: new Date().toISOString() }).catch(() => {});
    }
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      void channel.track({ user_id: userId, typing: false, online_at: new Date().toISOString() }).catch(() => {});
    }, 2500);
  }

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

  async function toggleRoomMute() {
    const next = !roomMuted;
    setRoomMuted(next);
    const { error } = await supabase
      .from("py_community_members")
      .update({ is_muted: next })
      .eq("room_id", roomId)
      .eq("user_id", userId);
    if (error) {
      setRoomMuted(!next);
      setError("အသံပိတ်/ဖွင့် မရပါ။ " + error.message);
    }
  }

  async function toggleMessageFlag(message: Message, field: "is_pinned" | "is_starred") {
    const next = !message[field];
    setMenuMessageId("");
    setMessages((previous) => previous.map((item) =>
      item.id === message.id ? { ...item, [field]: next } : item
    ));
    if (field === "is_pinned") {
      setPinnedMessage(next ? { ...message, is_pinned: true } : (pinnedMessage?.id === message.id ? null : pinnedMessage));
    }
    try {
      const { error } = await supabase
        .from("py_community_messages")
        .update({ [field]: next })
        .eq("id", message.id)
        .eq("room_id", roomId);
      if (error) throw error;
    } catch {
      setMessages((previous) => previous.map((item) =>
        item.id === message.id ? { ...item, [field]: !next } : item
      ));
      if (field === "is_pinned") void loadRoom();
      setError(field === "is_pinned"
        ? "Pin လုပ်မရသေးပါ။ Database SQL run ပြီးမှ အလုပ်လုပ်ပါမည်။"
        : "Star လုပ်မရသေးပါ။ Database SQL run ပြီးမှ အလုပ်လုပ်ပါမည်။");
    }
  }

  async function openForward(message: Message) {
    setMenuMessageId("");
    setForwardMessage(message);
    setForwardLoading(true);
    const { data: memberships } = await supabase
      .from("py_community_members")
      .select("room_id")
      .eq("user_id", userId)
      .limit(100);
    const ids = (memberships || []).map((row: any) => row.room_id).filter((id: string) => id !== roomId);
    if (ids.length) {
      const { data: roomRows } = await supabase
        .from("py_community_rooms")
        .select("id,room_type,title")
        .in("id", ids)
        .eq("is_active", true)
        .limit(100);
      const rows = (roomRows || []) as ForwardRoom[];
      try {
        const { data: targetMembers } = await supabase
          .from("py_community_members")
          .select("room_id,user_id")
          .in("room_id", ids)
          .neq("user_id", userId)
          .limit(200);
        const otherIds = Array.from(new Set((targetMembers || []).map((row: any) => row.user_id)));
        const { data: targetProfiles } = otherIds.length
          ? await supabase.from("profiles").select("id,full_name,username").in("id", otherIds)
          : { data: [] as any[] };
        const nameById = new Map((targetProfiles || []).map((profile: any) => [
          profile.id,
          profile.full_name || profile.username || "",
        ]));
        const nameByRoom = new Map<string, string>();
        (targetMembers || []).forEach((row: any) => {
          if (!nameByRoom.has(row.room_id) && nameById.get(row.user_id)) {
            nameByRoom.set(row.room_id, nameById.get(row.user_id)!);
          }
        });
        setForwardRooms(rows.map((row) => ({
          ...row,
          title: row.title || nameByRoom.get(row.id) || null,
        })));
      } catch {
        setForwardRooms(rows);
      }
    } else {
      setForwardRooms([]);
    }
    setForwardLoading(false);
  }

  async function forwardTo(targetRoomId: string) {
    if (!forwardMessage || !userId) return;
    const { error } = await supabase.from("py_community_messages").insert({
      room_id: targetRoomId,
      sender_id: userId,
      message_type: forwardMessage.message_type,
      content: forwardMessage.content,
      media_path: forwardMessage.media_path,
      media_name: forwardMessage.media_name,
      media_mime: forwardMessage.media_mime,
      media_size: forwardMessage.media_size,
    });
    if (error) {
      setError("ထပ်ဆင့်ပို့ မရပါ။ " + error.message);
    } else {
      setForwardMessage(null);
      setError("");
    }
  }

  function scrollToMessage(messageId: string) {
    document.getElementById(`message-${messageId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlightId(messageId);
    window.setTimeout(() => setHighlightId(""), 2000);
  }

  async function startRecording() {
    if (recording) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("ဒီ Browser မှာ အသံသွင်းလို့ မရပါ။");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"]
        .find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      recordChunksRef.current = [];
      recordStreamRef.current = stream;
      recorderRef.current = recorder;
      recorder.ondataavailable = (event) => {
        if (event.data.size) recordChunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        if (recordTimerRef.current) clearInterval(recordTimerRef.current);
        recordStreamRef.current?.getTracks().forEach((track) => track.stop());
        recordStreamRef.current = null;
        setRecording(false);
        if (recordActionRef.current !== "send" || !recordChunksRef.current.length) return;
        const type = recorder.mimeType || "audio/webm";
        const ext = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
        const file = new File(
          [new Blob(recordChunksRef.current, { type })],
          `voice-${Date.now()}.${ext}`,
          { type }
        );
        void sendFile(file);
      };
      recordActionRef.current = "cancel";
      recorder.start();
      setRecordSeconds(0);
      setRecording(true);
      setError("");
      recordTimerRef.current = setInterval(() => setRecordSeconds((value) => value + 1), 1000);
    } catch {
      setError("မိုက်ခရိုဖုန်း ခွင့်ပြုချက် မရပါ။ Browser Settings မှ ခွင့်ပြုပေးပါ။");
    }
  }

  function stopRecording(action: "send" | "cancel") {
    recordActionRef.current = action;
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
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
            {typingUserIds.length
              ? "စာရိုက်နေသည်…"
              : room.room_type === "direct" && partnerId && onlineUserIds.includes(partnerId)
                ? "🟢 Online"
                : room.room_type === "group" ? "Group Chat" : "Private Chat"}
          </p>
        </div>
        <button type="button" onClick={() => setSearchOpen((open) => !open)} aria-label="စာရှာရန်" className="rounded-lg border border-white/30 px-3 py-2">🔍</button>
        <button type="button" onClick={() => void toggleRoomMute()} aria-label={roomMuted ? "အသံပြန်ဖွင့်ရန်" : "အသံပိတ်ရန်"} title={roomMuted ? "အသံပိတ်ထားသည်" : "အသံပိတ်ရန်"} className="rounded-lg border border-white/30 px-3 py-2">{roomMuted ? "🔕" : "🔔"}</button>
        {userId && room.room_type === "direct" && (
          <CallPanel
            roomId={roomId}
            userId={userId}
            roomType={room.room_type}
            inline
          />
        )}
      </header>

      {searchOpen && (
        <div className="border-b border-[#eadcc8] bg-white px-3 py-2">
          <div className="mx-auto max-w-2xl">
            <input
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ဒီ Chat ထဲက စာရှာပါ..."
              className="w-full rounded-xl border border-[#eadcc8] bg-[#fffaf5] px-3 py-2 text-sm outline-none focus:border-[#b99558]"
            />
            {searchQuery.trim() && (() => {
              const keyword = searchQuery.trim().toLowerCase();
              const matches = messages.filter((message) =>
                !message.is_deleted &&
                `${message.content || ""} ${message.media_name || ""}`.toLowerCase().includes(keyword)
              );
              return (
                <div className="mt-2 max-h-48 overflow-y-auto">
                  <p className="text-xs font-bold text-[#791e30]">တွေ့ရှိမှု {matches.length} ခု (ဖတ်ပြီးစာများထဲမှ)</p>
                  {matches.slice(-20).reverse().map((message) => (
                    <button key={message.id} type="button" onClick={() => scrollToMessage(message.id)} className="mt-1 block w-full truncate rounded-lg bg-[#fffaf5] px-3 py-2 text-left text-sm">
                      {message.content || message.media_name || "ဖိုင်"}
                    </button>
                  ))}
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {(() => {
        const pinned = pinnedMessage || [...messages].reverse().find((message) => message.is_pinned && !message.is_deleted);
        return pinned ? (
          <button type="button" onClick={() => scrollToMessage(pinned.id)} className="border-b border-[#eadcc8] bg-[#fff5e8] px-3 py-2 text-left text-xs text-[#791e30]">
            <span className="mx-auto block max-w-2xl truncate">📌 <b>Pin လုပ်ထားသောစာ:</b> {pinned.content || pinned.media_name || "ဖိုင်"}</span>
          </button>
        ) : null;
      })()}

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
              id={`message-${message.id}`}
              className={`flex items-center gap-1.5 rounded-2xl ${highlightId === message.id ? "outline outline-2 outline-[#b99558]" : ""} ${mine ? "justify-end" : "justify-start"}`}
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
                    {message.is_starred && <span> ⭐</span>}
                    {mine && !message.is_deleted && (
                      otherLastReadAt && otherLastReadAt >= message.created_at
                        ? <span className="ml-1 font-bold text-sky-300">✓✓</span>
                        : <span className="ml-1">✓</span>
                    )}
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
                    <button type="button" onClick={() => void toggleMessageFlag(message, "is_pinned")} className="rounded-lg bg-white px-3 py-2 font-bold">
                      {message.is_pinned ? "📌 Pin ဖြုတ်ရန်" : "📌 Pin လုပ်ရန်"}
                    </button>
                    <button type="button" onClick={() => void toggleMessageFlag(message, "is_starred")} className="rounded-lg bg-white px-3 py-2 font-bold">
                      {message.is_starred ? "⭐ Star ဖြုတ်ရန်" : "⭐ Star လုပ်ရန်"}
                    </button>
                    <button type="button" onClick={() => void openForward(message)} className="rounded-lg bg-white px-3 py-2 font-bold">
                      ↪ ထပ်ဆင့်ပို့ရန်
                    </button>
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

      {forwardMessage && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/50 p-3 sm:items-center" onClick={() => setForwardMessage(null)}>
          <div className="max-h-[80vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-4" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-bold text-[#791e30]">ဘယ် Chat သို့ ပို့မလဲ</h2>
              <button type="button" onClick={() => setForwardMessage(null)} className="px-2 text-stone-500">✕</button>
            </div>
            {forwardLoading ? <p className="py-6 text-center text-sm text-stone-500">ယူနေသည်...</p>
              : forwardRooms.length === 0 ? <p className="py-6 text-center text-sm text-stone-500">အခြား Chat မရှိသေးပါ။</p>
              : forwardRooms.map((target) => (
                <button key={target.id} type="button" onClick={() => void forwardTo(target.id)} className="mb-2 flex w-full items-center gap-3 rounded-xl border border-[#eadcc8] px-3 py-3 text-left font-bold text-[#302326]">
                  <span>{target.room_type === "group" ? "👥" : "🦉"}</span>
                  <span className="truncate">{target.title || (target.room_type === "group" ? "Group Chat" : "တိုက်ရိုက်စကားပြော")}</span>
                </button>
              ))}
          </div>
        </div>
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

          {recording && (
            <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-bold text-red-700">
              <span className="animate-pulse">🔴</span>
              <span className="flex-1">အသံသွင်းနေသည်… {Math.floor(recordSeconds / 60)}:{String(recordSeconds % 60).padStart(2, "0")}</span>
              <button type="button" onClick={() => stopRecording("cancel")} className="rounded-lg bg-white px-3 py-1 text-stone-600">ပယ်ဖျက်</button>
              <button type="button" onClick={() => stopRecording("send")} className="rounded-lg bg-[#791e30] px-3 py-1 text-white">ပို့မည်</button>
            </div>
          )}
          {emojiOpen && (
            <div className="grid grid-cols-8 gap-1 rounded-2xl border border-[#eadcc8] bg-[#fffaf5] p-2">
              {EMOJIS.map((emoji) => (
                <button key={emoji} type="button" onClick={() => { setDraft((value) => value + emoji); notifyTyping(); }} className="rounded-lg py-1 text-xl hover:bg-white">{emoji}</button>
              ))}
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
          <button type="button" onClick={() => setEmojiOpen((open) => !open)} aria-label="Emoji" className="flex h-12 w-10 shrink-0 items-center justify-center rounded-2xl border border-[#b99558] text-xl">😊</button>
          <button type="button" onClick={() => void startRecording()} disabled={recording || uploading} aria-label="အသံသွင်းရန်" className="flex h-12 w-10 shrink-0 items-center justify-center rounded-2xl border border-[#b99558] text-xl disabled:opacity-40">🎤</button>
          <textarea
            value={draft}
            onChange={(e) => { setDraft(e.target.value); notifyTyping(); }}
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
