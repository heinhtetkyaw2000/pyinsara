"use client";

import OwlLoader from "@/components/owl-loader";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { triggerPush } from "@/lib/push";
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

// Force the browser to paint a video frame as the preview thumbnail:
// append a #t= media fragment (after any signed-URL query string) and
// seek slightly into the video once metadata loads. Without this,
// Android Chrome shows a grey/black poster until play is pressed.
function videoFrameSrc(url: string): string {
  if (!url) return url;
  const base = url.split("#")[0];
  return `${base}#t=0.5`;
}

function seekVideoFrame(event: { currentTarget: HTMLVideoElement }) {
  const video = event.currentTarget;
  try {
    if (video.currentTime < 0.1 && Number.isFinite(video.duration) && video.duration > 0) {
      video.currentTime = Math.min(0.5, video.duration / 2);
    }
  } catch {
    // Seeking before enough data loads can throw on some browsers;
    // the #t= fragment alone still gives a first frame.
  }
}

type ForwardRoom = { id: string; room_type: string; title: string | null };
// Phase 3: owl stickers (public/owls/*.webp). The live DB rejects
// message_type "sticker", so stickers are sent as message_type "text"
// with a [[sticker:/owls/xxx.webp]] marker in content (validated against
// STICKERS below) and rendered as a large image. Legacy message_type
// "sticker" rows still render too. No media_path, so the signed URL flow
// for uploads is untouched.
const STICKERS = [
  { src: "/owls/love.webp", label: "ချစ်တယ်" },
  { src: "/owls/funny.webp", label: "ရယ်စရာ" },
  { src: "/owls/sad.webp", label: "ဝမ်းနည်း" },
  { src: "/owls/wow.webp", label: "အံ့ဩ" },
  { src: "/owls/angry.webp", label: "ဒေါသထွက်" },
  { src: "/owls/thanks.webp", label: "ကျေးဇူးတင်" },
];

function stickerLabel(content: string | null): string {
  return STICKERS.find((sticker) => sticker.src === content)?.label || "ဇီးကွက် စတစ်ကာ";
}

function isStickerPath(content: string | null): content is string {
  return !!content && STICKERS.some((sticker) => sticker.src === content);
}

// Marker sent inside a text message, e.g. [[sticker:/owls/love.webp]].
function stickerMarker(src: string): string {
  return `[[sticker:${src}]]`;
}

function parseStickerMarker(content: string | null): string | null {
  if (!content) return null;
  const match = content.trim().match(/^\[\[sticker:(\/owls\/[a-z]+\.webp)\]\]$/);
  return match && isStickerPath(match[1]) ? match[1] : null;
}

// Sticker image path for a message, from either the new text marker or
// legacy message_type "sticker" rows.
function stickerSrcOf(message: Message): string | null {
  if (message.message_type === "sticker") {
    return isStickerPath(message.content) ? message.content : null;
  }
  if (message.message_type === "text") return parseStickerMarker(message.content);
  return null;
}

// Plain-text rendering of a message for export / search / previews.
function messageText(message: Message): string {
  if (message.is_deleted) return "ဤမက်ဆေ့ကို ဖျက်လိုက်သည်";
  switch (message.message_type) {
    case "text": {
      const sticker = parseStickerMarker(message.content);
      return sticker ? `🦉 [စတစ်ကာ: ${stickerLabel(sticker)}]` : message.content || "";
    }
    case "sticker": return `🦉 [စတစ်ကာ: ${stickerLabel(message.content)}]`;
    case "image": return `[ဓာတ်ပုံ${message.media_name ? `: ${message.media_name}` : ""}]`;
    case "video": return `[ဗီဒီယို${message.media_name ? `: ${message.media_name}` : ""}]`;
    case "audio": return `[အသံဖိုင်${message.media_name ? `: ${message.media_name}` : ""}]`;
    case "file": return `[ဖိုင်: ${message.media_name || message.content || ""}]`;
    case "location": return "[တည်နေရာ]";
    case "contact": {
      try { return `[အဆက်အသွယ်: ${JSON.parse(message.content || "{}").full_name || ""}]`; }
      catch { return "[အဆက်အသွယ်]"; }
    }
    case "article": {
      try { const a = JSON.parse(message.content || "{}"); return `[ဆောင်းပါး: ${a.title || a.url || ""}]`; }
      catch { return "[ဆောင်းပါး]"; }
    }
    default: return message.content || `[${message.message_type}]`;
  }
}

// Phase 3: community appearance (theme + wallpaper), stored locally.
type PyTheme = "light" | "dark";
type PyWallpaper = "owl" | "plain" | "gradient";

function applyPyAppearance(theme: PyTheme, wallpaper: PyWallpaper) {
  try {
    document.documentElement.dataset.pyTheme = theme;
    document.documentElement.dataset.pyWallpaper = wallpaper;
  } catch {}
}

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

export default function ChatRoomPage() {
  const params = useParams<{ id: string }>();
  const roomId = params.id;
  const router = useRouter();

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
  // Phase 2: safety + groups (all tolerant until SQL runs)
  const [blockedIds, setBlockedIds] = useState<string[]>([]);
  const [hiddenIds, setHiddenIds] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deletingChat, setDeletingChat] = useState(false);
  const [pyTheme, setPyTheme] = useState<PyTheme>("light");
  const [pyWallpaper, setPyWallpaper] = useState<PyWallpaper>("owl");

  useEffect(() => {
    try {
      const theme = localStorage.getItem("py-theme") === "dark" ? "dark" : "light";
      const storedWallpaper = localStorage.getItem("py-wallpaper");
      const wallpaper: PyWallpaper =
        storedWallpaper === "plain" || storedWallpaper === "gradient" ? storedWallpaper : "owl";
      setPyTheme(theme);
      setPyWallpaper(wallpaper);
      applyPyAppearance(theme, wallpaper);
    } catch {}
    const onAppearance = (event: Event) => {
      const detail = (event as CustomEvent<{ theme: PyTheme; wallpaper: PyWallpaper }>).detail;
      if (detail) { setPyTheme(detail.theme); setPyWallpaper(detail.wallpaper); }
    };
    window.addEventListener("py-appearance", onAppearance);
    return () => window.removeEventListener("py-appearance", onAppearance);
  }, []);

  function changeAppearance(theme: PyTheme, wallpaper: PyWallpaper) {
    setPyTheme(theme);
    setPyWallpaper(wallpaper);
    try {
      localStorage.setItem("py-theme", theme);
      localStorage.setItem("py-wallpaper", wallpaper);
    } catch {}
    applyPyAppearance(theme, wallpaper);
    window.dispatchEvent(new CustomEvent("py-appearance", { detail: { theme, wallpaper } }));
  }
  const [announcement, setAnnouncement] = useState("");
  const [disappearingHours, setDisappearingHours] = useState<number | null>(null);
  const [groupAvatar, setGroupAvatar] = useState("");
  const [myRole, setMyRole] = useState("");
  const [groupMembers, setGroupMembers] = useState<{ user_id: string; role: string; name: string }[]>([]);
  const [inviteQuery, setInviteQuery] = useState("");
  const [inviteResults, setInviteResults] = useState<{ id: string; name: string }[]>([]);
  const [reportTarget, setReportTarget] = useState<{ userId: string; messageId?: string } | null>(null);
  const [reportReason, setReportReason] = useState("");
  const [showReadReceipts, setShowReadReceipts] = useState(true);
  const [hideOnline, setHideOnline] = useState(false);
  const hideOnlineRef = useRef(false);
  const sendTimesRef = useRef<number[]>([]);
  const groupPhotoInputRef = useRef<HTMLInputElement>(null);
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
  const menuOpenedAtRef = useRef(0);

  useEffect(() => {
    if (!menuMessageId) return;
    menuOpenedAtRef.current = Date.now();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuMessageId("");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuMessageId]);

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
    try { const k="pyinsara-read-rooms"; const m=JSON.parse(localStorage.getItem(k)||"{}"); m[roomId]=new Date().toISOString(); localStorage.setItem(k,JSON.stringify(m)); window.dispatchEvent(new CustomEvent("pyinsara:room-read",{detail:{roomId}})); } catch {}

    const { data: membership, error: memberError } = await supabase
      .from("py_community_members")
      .select("room_id,is_muted")
      .eq("room_id", roomId)
      .eq("user_id", auth.user.id)
      .maybeSingle();

    if (memberError || !membership) {
      setError("ဒီ စကားပြော ခန်းကို ဝင်ခွင့်မရှိပါ။");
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
      setError("စကားပြော ခန်းကို ရယူမရပါ။");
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
    // Phase 2 privacy: read own settings tolerantly before marking read.
    let receiptsOn = true;
    try {
      const { data: priv, error: privError } = await supabase
        .from("profiles")
        .select("show_read_receipts,show_last_seen")
        .eq("id", auth.user.id)
        .maybeSingle();
      if (!privError && priv) {
        receiptsOn = (priv as any).show_read_receipts !== false;
        setShowReadReceipts(receiptsOn);
        const hide = (priv as any).show_last_seen === false;
        setHideOnline(hide);
        hideOnlineRef.current = hide;
      }
    } catch {}
    if (receiptsOn && Date.now() - lastMarkReadRef.current > 1000) {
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
        let showPhoto = true;
        try {
          const { data: photoPriv, error: photoError } = await supabase
            .from("profiles").select("show_profile_photo").eq("id", otherId).maybeSingle();
          if (!photoError && photoPriv) showPhoto = (photoPriv as any).show_profile_photo !== false;
        } catch {}
        if (profile?.avatar_path && showPhoto) {
          const { data: avatarData } = await supabase.storage
            .from("py-community-media")
            .createSignedUrl(profile.avatar_path, 3600);
          setHeaderAvatar(avatarData?.signedUrl || "");
        } else {
          setHeaderAvatar("");
        }
      }
    } else {
      setHeaderName(roomData.title || "အုပ်စုစကားပြော");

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

    // Phase 2 tolerant loads: blocks, hides, room extras, member roles.
    try {
      const { data, error } = await supabase
        .from("py_community_blocks").select("blocked_id").eq("blocker_id", auth.user.id);
      if (!error && data) setBlockedIds(data.map((r: any) => r.blocked_id));
    } catch {}
    try {
      const { data, error } = await supabase
        .from("py_community_message_hides").select("message_id").eq("user_id", auth.user.id).limit(1000);
      if (!error && data) setHiddenIds(data.map((r: any) => r.message_id));
    } catch {}
    try {
      const { data, error } = await supabase
        .from("py_community_rooms").select("announcement,avatar_path,disappearing_hours")
        .eq("id", roomId).maybeSingle();
      if (!error && data) {
        setAnnouncement((data as any).announcement || "");
        setDisappearingHours((data as any).disappearing_hours ?? null);
        const ap = (data as any).avatar_path as string | null;
        if (ap) {
          if (ap.startsWith("http")) setGroupAvatar(ap);
          else {
            const { data: signed } = await supabase.storage.from("py-community-media").createSignedUrl(ap, 3600);
            setGroupAvatar(signed?.signedUrl || "");
          }
        }
      }
    } catch {}
    try {
      const { data: roleRows, error: roleError } = await supabase
        .from("py_community_members").select("user_id,role").eq("room_id", roomId);
      if (!roleError && roleRows) {
        const mine = roleRows.find((r: any) => r.user_id === auth.user!.id);
        setMyRole(mine?.role || (roomData.created_by === auth.user.id ? "owner" : "member"));
        if (roomData.room_type === "group") {
          const ids = roleRows.map((r: any) => r.user_id);
          const { data: profs } = await supabase.from("profiles")
            .select("id,full_name,username").in("id", ids);
          const nameById = new Map((profs || []).map((pr: any) => [pr.id, pr.full_name || pr.username || "အမည်မရှိ"]));
          setGroupMembers(roleRows.map((r: any) => ({
            user_id: r.user_id,
            role: r.role || "member",
            name: nameById.get(r.user_id) || senderNames[r.user_id] || "အမည်မရှိ",
          })));
        }
      }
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
      try { const k = "pyinsara-read-rooms"; const m = JSON.parse(localStorage.getItem(k) || "{}"); m[roomId] = new Date().toISOString(); localStorage.setItem(k, JSON.stringify(m)); window.dispatchEvent(new CustomEvent("pyinsara:room-read", { detail: { roomId } })); } catch {}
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
          if (!entry.hide_online && !online.includes(entry.user_id)) online.push(entry.user_id);
          if (entry.typing && !typing.includes(entry.user_id)) typing.push(entry.user_id);
        });
        setOnlineUserIds(online);
        setTypingUserIds(typing);
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          await channel.track({ user_id: userId, typing: false, hide_online: hideOnlineRef.current, online_at: new Date().toISOString() });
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
      void channel.track({ user_id: userId, typing: true, hide_online: hideOnlineRef.current, online_at: new Date().toISOString() }).catch(() => {});
    }
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      void channel.track({ user_id: userId, typing: false, hide_online: hideOnlineRef.current, online_at: new Date().toISOString() }).catch(() => {});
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

  function checkCanSend(): boolean {
    if (room?.room_type === "direct" && partnerId && blockedIds.includes(partnerId)) {
      setError("ဒီသူကို ပိတ်ဆို့ ထားသောကြောင့် စာပို့၍ မရပါ။");
      return false;
    }
    const now = Date.now();
    sendTimesRef.current = sendTimesRef.current.filter((t) => now - t < 15000);
    if (sendTimesRef.current.length >= 10) {
      setError("စာများ အရမ်းမြန်မြန် ပို့နေပါသည်။ ခဏစောင့်ပြီးမှ ထပ်ပို့ပါ။");
      return false;
    }
    sendTimesRef.current.push(now);
    return true;
  }

  async function sendMessage(e: React.FormEvent) {
    e.preventDefault();
    const content = draft.trim();
    if (!content || !userId) return;
    if (!checkCanSend()) return;
    setError("");
    const replyId = replyTo?.id || null;
    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const optimistic: Message = { id: tempId, room_id: roomId, sender_id: userId, message_type: "text", content, is_deleted: false, is_edited: false, reply_to: replyId, media_path: null, media_name: null, media_mime: null, media_size: null, created_at: new Date().toISOString() };
    setMessages((prev) => [...prev, optimistic]);
    setDraft(""); setReplyTo(null);
    const { data, error: sendError } = await supabase.from("py_community_messages").insert({ room_id: roomId, sender_id: userId, message_type: "text", content, reply_to: replyId }).select("*").single();
    if (sendError) { setMessages((prev) => prev.filter((m) => m.id !== tempId)); setDraft(content); setError("စာပို့မရပါ။ " + sendError.message); }
    else if (data) { setMessages((prev) => prev.map((m) => m.id === tempId ? (data as Message) : m)); triggerPush({ kind: "chat", messageId: (data as Message).id }); }
  }

  async function sendSticker(sticker: (typeof STICKERS)[number]) {
    if (!userId || sending) return;
    if (!checkCanSend()) return;
    setSending(true);
    setError("");
    // Live DB rejects message_type "sticker": send as text with a marker
    // that stickerSrcOf() renders back as a large sticker image.
    const { data: stickerRow, error: sendError } = await supabase
      .from("py_community_messages")
      .insert({
        room_id: roomId,
        sender_id: userId,
        message_type: "text",
        content: stickerMarker(sticker.src),
        reply_to: replyTo?.id || null,
      }).select("id").single();
    if (sendError) {
      setError("စတစ်ကာ ပို့မရပါ။ " + sendError.message);
      setSending(false);
      return;
    }
    if (stickerRow?.id) triggerPush({ kind: "chat", messageId: stickerRow.id });
    setEmojiOpen(false);
    setReplyTo(null);
    void loadRoom();
    setSending(false);
  }

  // Phase 3: export the messages currently loaded on this device.
  function exportChat(format: "txt" | "json") {
    const exportable = messages.filter(
      (message) =>
        !hiddenIds.includes(message.id) &&
        (message.sender_id === userId || !blockedIds.includes(message.sender_id))
    );
    const title = room?.room_type === "direct" ? headerName || "တိုက်ရိုက်စကားပြော" : room?.title || "အုပ်စုစကားပြော";
    const stamp = new Date();
    const yyyymmdd = `${stamp.getFullYear()}${String(stamp.getMonth() + 1).padStart(2, "0")}${String(stamp.getDate()).padStart(2, "0")}`;
    let body: string;
    if (format === "json") {
      body = JSON.stringify(
        {
          app: "Pyinsara",
          room: title,
          room_id: roomId,
          exported_at: stamp.toISOString(),
          note: "ဖတ်ပြီးစာများသာ (loaded messages only)",
          messages: exportable.map((message) => ({
            sender: senderNames[message.sender_id] || (message.sender_id === userId ? "ကိုယ်တိုင်" : "အမည်မရှိ"),
            sender_id: message.sender_id,
            type: message.message_type,
            text: messageText(message),
            media_name: message.media_name,
            created_at: message.created_at,
          })),
        },
        null,
        2
      );
    } else {
      const lines = [
        `ပဉ္စရာ စကားပြော အရန်သိမ်းဆည်းမှု — ${title}`,
        `ထုတ်ယူချိန်: ${stamp.toLocaleString("my-MM")}`,
        "မှတ်ချက်: ဒီဖုန်းမှာ ဖတ်ပြီးစာများသာ ပါဝင်သည် (loaded messages only)။ အဟောင်းစာများ လိုလျှင် အပေါ်သို့ scroll လုပ်ပြီး ထပ်ဖတ်ပြီးမှ ထုတ်ယူပါ။",
        "",
        ...exportable.map((message) => {
          const name = senderNames[message.sender_id] || (message.sender_id === userId ? "ကိုယ်တိုင်" : "အမည်မရှိ");
          return `[${new Date(message.created_at).toLocaleString("my-MM")}] ${name}: ${messageText(message)}`;
        }),
      ];
      body = lines.join("\n");
    }
    const blob = new Blob([body], { type: format === "json" ? "application/json" : "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `pyinsara-chat-${yyyymmdd}.${format}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice(`စကားပြော အရန်သိမ်းဆည်းမှု (${exportable.length} စာ) ထုတ်ယူပြီးပါပြီ။ ဖတ်ပြီးစာများသာ ပါဝင်သည်။`);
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
    if (!checkCanSend()) return;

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

    const { data: mediaRow, error: messageError } = await supabase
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
      }).select("id").single();

    if (messageError) {
      setError("ဖိုင်တင်ပြီးပါပြီ။ စာ မသိမ်းနိုင်ပါ။ " + messageError.message);
    } else {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl("");
      setSelectedFile(null);
      setReplyTo(null);
      if (mediaRow?.id) triggerPush({ kind: "chat", messageId: mediaRow.id });
      await loadRoom();
    }

    setUploading(false);
  }

  async function shareLocation() {
    setAttachmentMenuOpen(false);

    if (!navigator.geolocation) {
      setError("ဒီဖုန်း ဘရောက်ဆာ မှာ တည်နေရာ အသုံးမပြုနိုင်ပါ။");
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
          setError("တည်နေရာ မပို့နိုင်ပါ။ " + sendError.message);
        } else {
          setReplyTo(null);
          await loadRoom();
        }
      },
      (geoError) => {
        setError(
          geoError.code === 1
            ? "တည်နေရာ ခွင့်ပြုချက် မရပါ။ ဖုန်း ဆက်တင်မှ ခွင့်ပြုပေးပါ။"
            : "လက်ရှိ တည်နေရာ ကို ရယူမရပါ။ ထပ်ကြိုးစားပါ။"
        );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  }

  async function shareContact() {
    setAttachmentMenuOpen(false);
    const term = window.prompt("မျှဝေမည့်သူ၏ အမည် သို့မဟုတ် အသုံးပြုသူအမည် ကို ရိုက်ထည့်ပါ။");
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
      setError("ရှာဖွေထားသော အဆက်အသွယ် ကို မတွေ့ပါ။");
      return;
    }

    const choices = matches
      .map((profile, index) => `${index + 1}. ${profile.full_name || profile.username || "အမည်မရှိ"}${profile.username ? ` (@${profile.username})` : ""}`)
      .join("\n");
    const answer = window.prompt(`မျှဝေမည့် အဆက်အသွယ် နံပါတ်ကို ရွေးပါ။\n${choices}`);
    if (!answer) return;

    const index = Number(answer) - 1;
    if (!Number.isInteger(index) || index < 0 || index >= matches.length) {
      setError("အဆက်အသွယ် နံပါတ် မှားယွင်းနေပါတယ်။");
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

    if (sendError) setError("အဆက်အသွယ် မမျှဝေနိုင်ပါ။ " + sendError.message);
    else { setReplyTo(null); await loadRoom(); }
  }

  async function shareArticle() {
    setAttachmentMenuOpen(false);
    const rawUrl = window.prompt("မျှဝေမည့် ဆောင်းပါး / ဝဘ်ဆိုက် URL ကို ထည့်ပါ။");
    if (!rawUrl?.trim()) return;

    let url: URL;
    try {
      url = new URL(rawUrl.trim());
      if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error();
    } catch {
      setError("မှန်ကန်သော http သို့မဟုတ် https URL ထည့်ပါ။");
      return;
    }

    const title = window.prompt("ဆောင်းပါး ခေါင်းစဉ် (မထည့်လည်းရပါတယ်)") || url.hostname;
    const { error: sendError } = await supabase.from("py_community_messages").insert({
      room_id: roomId,
      sender_id: userId,
      message_type: "article",
      content: JSON.stringify({ url: url.toString(), title: title.trim() || url.hostname }),
      reply_to: replyTo?.id || null,
    });

    if (sendError) setError("ဆောင်းပါး မမျှဝေနိုင်ပါ။ " + sendError.message);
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
    const stickerSrc = stickerSrcOf(message);
    const text = stickerSrc
      ? `🦉 ${stickerLabel(stickerSrc)}`
      : message.content || "";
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

  async function toggleBlock(targetId: string) {
    if (!targetId || !userId) return;
    const isBlocked = blockedIds.includes(targetId);
    try {
      if (isBlocked) {
        const { error } = await supabase.from("py_community_blocks")
          .delete().eq("blocker_id", userId).eq("blocked_id", targetId);
        if (error) throw error;
        setBlockedIds((prev) => prev.filter((id) => id !== targetId));
        setNotice("ပိတ်ဆို့မှု ဖြုတ်လိုက်ပါပြီ။");
      } else {
        if (!window.confirm("ဒီသူကို ပိတ်ဆို့ မှာ သေချာပါသလား။ သူ့စာများ မမြင်ရတော့ပါ။")) return;
        const { error } = await supabase.from("py_community_blocks")
          .insert({ blocker_id: userId, blocked_id: targetId });
        if (error) throw error;
        setBlockedIds((prev) => [...prev, targetId]);
        setNotice("ပိတ်ဆို့လိုက်ပါပြီ။");
      }
      setError("");
    } catch {
      setError("ပိတ်ဆို့မရသေးပါ။ ဒေတာဘေ့စ် ပြင်ဆင်ပြီးမှ အလုပ်လုပ်ပါမည်။");
    }
  }

  async function submitReport() {
    if (!reportTarget || !userId) return;
    try {
      const { error } = await supabase.from("py_community_reports").insert({
        reporter_id: userId,
        reported_user_id: reportTarget.userId || null,
        room_id: roomId,
        message_id: reportTarget.messageId || null,
        reason: reportReason.trim() || "အကြောင်းရင်း မဖော်ပြထားပါ",
      });
      if (error) throw error;
      setNotice("တိုင်ကြားချက် ပို့ပြီးပါပြီ။ စီမံခန့်ခွဲသူ စစ်ဆေးပါမည်။");
      setError("");
    } catch {
      setError("တိုင်ကြားချက် ပို့မရသေးပါ။ ဒေတာဘေ့စ် ပြင်ဆင်ပြီးမှ အလုပ်လုပ်ပါမည်။");
    }
    setReportTarget(null);
    setReportReason("");
  }

  async function deleteForMe(message: Message) {
    setMenuMessageId("");
    setHiddenIds((prev) => [...prev, message.id]);
    try {
      const { error } = await supabase.from("py_community_message_hides")
        .insert({ user_id: userId, message_id: message.id });
      if (error) throw error;
    } catch {
      setError("ကိုယ့်အတွက်သာ ဖျက်ခြင်းကို မသိမ်းနိုင်သေးပါ။ ဒေတာဘေ့စ် ပြင်ဆင်ပြီးမှ အမြဲတမ်း အလုပ်လုပ်ပါမည်။");
    }
  }

  const isGroupAdmin = myRole === "owner" || myRole === "admin" || room?.created_by === userId;

  async function deleteChat() {
    if (!userId || deletingChat) return;
    setDeletingChat(true);
    // Hide loaded messages for me first (tolerant if table/SQL missing).
    try {
      const rows = messages.map((m) => ({ user_id: userId, message_id: m.id }));
      if (rows.length) {
        await supabase.from("py_community_message_hides").upsert(rows, { ignoreDuplicates: true });
      }
    } catch {}
    let removed = false;
    try {
      const { data, error } = await supabase
        .from("py_community_members")
        .delete()
        .eq("room_id", roomId)
        .eq("user_id", userId)
        .select("room_id");
      if (!error && data && data.length > 0) removed = true;
    } catch {}
    if (!removed) {
      // RLS may block membership delete: hide on this phone instead.
      try {
        const hidden = JSON.parse(window.localStorage.getItem("pyinsara-hidden-rooms") || "[]");
        const next = Array.from(new Set([...(Array.isArray(hidden) ? hidden : []), roomId]));
        window.localStorage.setItem("pyinsara-hidden-rooms", JSON.stringify(next));
      } catch {}
    }
    router.push("/community");
  }

  async function updateRoomField(fields: Record<string, unknown>, okText: string) {
    try {
      const { error } = await supabase.from("py_community_rooms").update(fields).eq("id", roomId);
      if (error) throw error;
      setNotice(okText);
      setError("");
      await loadRoom();
    } catch {
      setError("သိမ်းမရသေးပါ။ ဒေတာဘေ့စ် ပြင်ဆင်ပြီးမှ / ခွင့်ပြုချက် ရှိမှ အလုပ်လုပ်ပါမည်။");
    }
  }

  async function searchInvite() {
    const q = inviteQuery.trim();
    if (!q) return;
    const [{ data: byName }, { data: byUsername }] = await Promise.all([
      supabase.from("profiles").select("id,full_name,username").ilike("full_name", `%${q}%`).limit(10),
      supabase.from("profiles").select("id,full_name,username").ilike("username", `%${q}%`).limit(10),
    ]);
    const memberIds = new Set(groupMembers.map((m) => m.user_id));
    const merged = Array.from(new Map([...(byName || []), ...(byUsername || [])]
      .map((pr: any) => [pr.id, pr])).values())
      .filter((pr: any) => !memberIds.has(pr.id));
    setInviteResults(merged.map((pr: any) => ({
      id: pr.id, name: pr.full_name || pr.username || "အမည်မရှိ",
    })));
  }

  async function copyRoomInvite() {
    const { data, error } = await supabase.rpc(
      "py_community_create_room_invite",
      { p_room_id: roomId }
    );

    let textToCopy = "";
    if (!error) {
      const result = Array.isArray(data) ? data[0] : data;
      const code =
        typeof result === "string" ? result
        : (result as { code?: string; invite_code?: string } | null)?.code ||
          (result as { code?: string; invite_code?: string } | null)?.invite_code;
      if (!code) {
        setError("ဖိတ်ခေါ်ကုဒ် ဖန်တီးပြီးပါပြီ။ ကုဒ်ကို ပြန်မရရှိပါ။ ထပ်ကြိုးစားပါ။");
        return;
      }
      textToCopy = `${window.location.origin}/community?join=${encodeURIComponent(code)}`;
    } else if (isMissingRpc(error)) {
      // RPC မရှိသေးမှသာ room id ကို ဖိတ်ခေါ်ကုဒ်အဖြစ် ကူးသည်။
      textToCopy = roomId;
    } else {
      setError("ဖိတ်ခေါ်ကုဒ် ဖန်တီးမရပါ။ " + error.message);
      return;
    }

    try {
      await navigator.clipboard.writeText(textToCopy);
      setNotice("ဖိတ်ခေါ်လင့်ခ် ကူးပြီးပါပြီ။ ဆက်သွယ်ရေး ဆက်တင်မှ ကုဒ်ထည့်ပြီး ဝင်နိုင်ပါသည်။");
    } catch {
      window.prompt("ဖိတ်ခေါ်လင့်ခ်ကို ကူးယူပါ။", textToCopy);
    }
  }

  async function inviteMember(targetId: string) {
    try {
      const { error } = await supabase.from("py_community_members")
        .insert({ room_id: roomId, user_id: targetId, role: "member" });
      if (error) throw error;
      setNotice("အဖွဲ့ဝင် ထည့်ပြီးပါပြီ။");
      setInviteResults([]);
      setInviteQuery("");
      await loadRoom();
    } catch {
      setError("အဖွဲ့ဝင် ထည့်မရပါ။ ခွင့်ပြုချက် ကြောင့် ဖြစ်နိုင်ပါသည်။");
    }
  }

  async function removeMember(targetId: string) {
    if (!window.confirm("ဒီအဖွဲ့ဝင်ကို ဖယ်ရှားမှာ သေချာပါသလား။")) return;
    try {
      const { error } = await supabase.from("py_community_members")
        .delete().eq("room_id", roomId).eq("user_id", targetId);
      if (error) throw error;
      setNotice("အဖွဲ့ဝင် ဖယ်ရှားပြီးပါပြီ။");
      await loadRoom();
    } catch {
      setError("အဖွဲ့ဝင် ဖယ်ရှားမရပါ။ ခွင့်ပြုချက် ကြောင့် ဖြစ်နိုင်ပါသည်။");
    }
  }

  async function setMemberRole(targetId: string, role: string) {
    try {
      const { error } = await supabase.from("py_community_members")
        .update({ role }).eq("room_id", roomId).eq("user_id", targetId);
      if (error) throw error;
      setNotice(role === "admin" ? "စီမံသူ ခန့်ပြီးပါပြီ။" : "စီမံသူ ဖြုတ်ပြီးပါပြီ။");
      await loadRoom();
    } catch {
      setError("အခန်းကဏ္ဍ ပြောင်းမရပါ။ ခွင့်ပြုချက် ကြောင့် ဖြစ်နိုင်ပါသည်။");
    }
  }

  async function uploadGroupPhoto(file: File) {
    try {
      const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
      const path = `rooms/${roomId}/avatar-${crypto.randomUUID()}.${ext}`;
      const { error: upError } = await supabase.storage.from("py-community-media")
        .upload(path, file, { contentType: file.type, upsert: false });
      if (upError) throw upError;
      const { data: signed } = await supabase.storage.from("py-community-media")
        .createSignedUrl(path, 60 * 60 * 24 * 365);
      await updateRoomField({ avatar_path: signed?.signedUrl || path }, "အုပ်စု ဓာတ်ပုံ ပြောင်းပြီးပါပြီ။");
    } catch {
      setError("အုပ်စု ဓာတ်ပုံ တင်မရသေးပါ။ ဒေတာဘေ့စ် ပြင်ဆင်ပြီးမှ အလုပ်လုပ်ပါမည်။");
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
        ? "ချိတ်၍ မရသေးပါ။ ဒေတာဘေ့စ် ပြင်ဆင်ပြီးမှ အလုပ်လုပ်ပါမည်။"
        : "ကြယ်မှတ်၍ မရသေးပါ။ ဒေတာဘေ့စ် ပြင်ဆင်ပြီးမှ အလုပ်လုပ်ပါမည်။");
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
    const forwardSticker = stickerSrcOf(forwardMessage);
    const { error } = await supabase.from("py_community_messages").insert({
      room_id: targetRoomId,
      sender_id: userId,
      // Legacy "sticker" type is rejected by live DB: forward as marker.
      message_type: forwardSticker ? "text" : forwardMessage.message_type,
      content: forwardSticker ? stickerMarker(forwardSticker) : forwardMessage.content,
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
      setError("ဒီ ဘရောက်ဆာ မှာ အသံသွင်းလို့ မရပါ။");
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
      setError("မိုက်ခရိုဖုန်း ခွင့်ပြုချက် မရပါ။ ဘရောက်ဆာ ဆက်တင်မှ ခွင့်ပြုပေးပါ။");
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

  const visibleMessages = messages.filter((message) => {
    if (hiddenIds.includes(message.id)) return false;
    if (message.sender_id !== userId && blockedIds.includes(message.sender_id)) return false;
    if (disappearingHours && disappearingHours > 0) {
      const cutoff = Date.now() - disappearingHours * 3600 * 1000;
      if (new Date(message.created_at).getTime() < cutoff) return false;
    }
    return true;
  });

  if (loading) {
    return (
      <OwlLoader className="min-h-screen bg-[#fffaf5]" />
    );
  }

  if (!room) {
    return (
      <main className="min-h-screen bg-[#fffaf5] p-6">
        <Link href="/community" className="text-[#791e30]">
          ← ဆက်သွယ်ရေး သို့ပြန်ရန်
        </Link>
        <p className="mt-6 rounded-xl bg-red-50 p-4 text-red-700">
          {error || "စကားပြော ခန်း မတွေ့ပါ။"}
        </p>
      </main>
    );
  }

  return (
    <main className="py-community fixed inset-0 flex flex-col overflow-hidden bg-[#fffaf5] text-[#302326]">
      <header className="sticky top-0 z-20 flex min-h-14 items-center gap-1.5 bg-[#791e30] px-2 py-2 text-white shadow">
        <Link
          href="/community"
          className="shrink-0 rounded-lg border border-white/30 px-1.5 py-1.5 text-sm"
        >
          ←
        </Link>

        <button type="button" onClick={() => setSettingsOpen((open) => !open)} aria-label="စကားပြော ဆက်တင်" className="flex min-w-0 flex-1 items-center gap-1.5 text-left">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#e2c17d] bg-white/15 text-lg text-[#e2c17d]">
          {room.room_type === "direct" && headerAvatar
            ? <img src={headerAvatar} alt={headerName} className="h-full w-full object-cover" />
            : room.room_type === "group" && groupAvatar
              ? <img src={groupAvatar} alt={room.title || "အုပ်စု"} className="h-full w-full object-cover" />
              : room.room_type === "group" ? "👥" : "🦉"}
        </span>

        <span className="min-w-0 flex-1">
          <h1 className="truncate text-sm font-bold leading-tight">
            {room.room_type === "direct"
              ? headerName || "တိုက်ရိုက်စကားပြော"
              : room.title || "အုပ်စု"}
          </h1>
          <p className="truncate text-xs text-[#f2dcae]">
            {typingUserIds.length
              ? "စာရိုက်နေသည်…"
              : room.room_type === "direct" && partnerId && onlineUserIds.includes(partnerId)
                ? "🟢 လိုင်းပေါ်ရှိသည်"
                : room.room_type === "group" ? "အုပ်စုစကားပြော" : "သီးသန့်စကားပြော"}
          </p>
        </span>
        </button>
        {userId && room.room_type === "direct" && (
          <CallPanel
            roomId={roomId}
            userId={userId}
            roomType={room.room_type}
            inline
          />
        )}
      </header>

      {announcement && (
        <div className="border-b border-[#eadcc8] bg-[#fff5e8] px-3 py-2 text-xs text-[#791e30]">
          <span className="mx-auto block max-w-2xl">📢 <b>ကြေညာချက်:</b> {announcement}</span>
        </div>
      )}

      {settingsOpen && (
        <div className="border-b border-[#eadcc8] bg-white px-3 py-3">
          <div className="mx-auto max-w-2xl space-y-3 text-sm">
            <p className="font-bold text-[#791e30]">⚙️ စကားပြော ဆက်တင်</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setSearchOpen((open) => !open)} className="rounded-lg bg-[#fff5e8] px-3 py-2 font-bold text-[#791e30]">🔍 ရှာဖွေရန်</button>
              <button type="button" onClick={() => void toggleRoomMute()} className="rounded-lg bg-[#fff5e8] px-3 py-2 font-bold text-[#791e30]">{roomMuted ? "🔔 အသံပြန်ဖွင့်ရန်" : "🔕 အသံပိတ်ရန်"}</button>
              <button type="button" onClick={() => setDeleteConfirmOpen(true)} className="rounded-lg bg-red-50 px-3 py-2 font-bold text-red-700">🗑️ စကားပြောခန်း ဖျက်ရန်</button>
            </div>
            {room.room_type === "direct" && partnerId && (
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => void toggleBlock(partnerId)} className="rounded-lg bg-red-50 px-3 py-2 font-bold text-red-700">
                  {blockedIds.includes(partnerId) ? "🚫 ပိတ်ဆို့မှု ဖြုတ်ရန်" : "🚫 ပိတ်ဆို့ရန်"}
                </button>
                <button type="button" onClick={() => setReportTarget({ userId: partnerId })} className="rounded-lg bg-[#fff5e8] px-3 py-2 font-bold text-[#791e30]">
                  ⚠️ တိုင်ကြားရန်
                </button>
              </div>
            )}
            {room.room_type === "group" && (
              <>
                <div>
                  <p className="mb-1 font-bold text-[#791e30]">👥 အဖွဲ့ဝင်များ ({groupMembers.length})</p>
                  {groupMembers.map((member) => (
                    <div key={member.user_id} className="flex items-center gap-2 border-b border-[#f1e8dd] py-1.5 last:border-0">
                      <span className="min-w-0 flex-1 truncate">
                        {member.name}
                        <span className="ml-1 text-xs text-stone-400">
                          {member.role === "owner" ? "(ပိုင်ရှင်)" : member.role === "admin" ? "(စီမံသူ)" : ""}
                        </span>
                      </span>
                      {myRole === "owner" && member.role !== "owner" && member.user_id !== userId && (
                        <button type="button" onClick={() => void setMemberRole(member.user_id, member.role === "admin" ? "member" : "admin")} className="rounded-lg bg-[#fff5e8] px-2 py-1 text-xs font-bold text-[#791e30]">
                          {member.role === "admin" ? "စီမံသူ ဖြုတ်" : "စီမံသူ ခန့်"}
                        </button>
                      )}
                      {isGroupAdmin && member.role !== "owner" && member.user_id !== userId && (
                        <button type="button" onClick={() => void removeMember(member.user_id)} className="rounded-lg bg-red-50 px-2 py-1 text-xs font-bold text-red-700">ဖယ်ရှား</button>
                      )}
                    </div>
                  ))}
                </div>
                {isGroupAdmin && (
                  <>
                    <div className="flex gap-2">
                      <input value={inviteQuery} onChange={(e) => setInviteQuery(e.target.value)} placeholder="ဖိတ်ခေါ်မည့်သူ အမည်/အသုံးပြုသူအမည် ရှာပါ" className="min-w-0 flex-1 rounded-xl border border-[#eadcc8] bg-[#fffaf5] px-3 py-2 outline-none" />
                      <button type="button" onClick={() => void searchInvite()} className="rounded-xl bg-[#791e30] px-3 py-2 font-bold text-white">ရှာရန်</button>
                    </div>
                    {inviteResults.map((result) => (
                      <div key={result.id} className="flex items-center gap-2">
                        <span className="flex-1 truncate">{result.name}</span>
                        <button type="button" onClick={() => void inviteMember(result.id)} className="rounded-lg bg-[#fff5e8] px-3 py-1 font-bold text-[#791e30]">ထည့်ရန်</button>
                      </div>
                    ))}
                    <div className="flex flex-wrap gap-2">
                      <button type="button" className="rounded-lg bg-[#fff5e8] px-3 py-2 font-bold text-[#791e30]" onClick={() => {
                        const name = window.prompt("အုပ်စု အမည်အသစ်", room.title || "");
                        if (name?.trim()) void updateRoomField({ title: name.trim() }, "အုပ်စု အမည် ပြောင်းပြီးပါပြီ။");
                      }}>✏️ အမည်ပြောင်းရန်</button>
                      <button type="button" className="rounded-lg bg-[#fff5e8] px-3 py-2 font-bold text-[#791e30]" onClick={() => groupPhotoInputRef.current?.click()}>🖼️ ဓာတ်ပုံပြောင်းရန်</button>
                      <input ref={groupPhotoInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.currentTarget.value = "";
                        if (file) void uploadGroupPhoto(file);
                      }} />
                      <button type="button" className="rounded-lg bg-[#fff5e8] px-3 py-2 font-bold text-[#791e30]" onClick={() => {
                        const text = window.prompt("ကြေညာချက် (ဖျက်ရန် အလွတ်ထားပါ)", announcement);
                        if (text !== null) void updateRoomField({ announcement: text.trim() || null }, "ကြေညာချက် သိမ်းပြီးပါပြီ။");
                      }}>📢 ကြေညာချက်</button>
                      <button type="button" className="rounded-lg bg-[#fff5e8] px-3 py-2 font-bold text-[#791e30]" onClick={() => void copyRoomInvite()}>🔗 ဖိတ်ခေါ်ကုဒ် ကူးရန်</button>
                    </div>
                  </>
                )}
              </>
            )}
            {(room.room_type === "direct" || isGroupAdmin) && (
              <label className="flex items-center gap-2">
                <span className="flex-1">⏳ ပျောက်ကွယ်စာ</span>
                <select
                  value={disappearingHours ?? 0}
                  onChange={(e) => {
                    const value = Number(e.target.value);
                    setDisappearingHours(value || null);
                    void updateRoomField({ disappearing_hours: value || null }, "ပျောက်ကွယ်စာ ဆက်တင် သိမ်းပြီးပါပြီ။");
                  }}
                  className="rounded-xl border border-[#eadcc8] bg-[#fffaf5] px-3 py-2"
                >
                  <option value={0}>ပိတ်ထားသည်</option>
                  <option value={24}>၂၄ နာရီ</option>
                  <option value={168}>၇ ရက်</option>
                </select>
              </label>
            )}
            <p className="text-xs text-stone-400">ပျောက်ကွယ်စာသည် ဒီဖုန်းတွင် ပြသမှုကိုသာ ဖျောက်ထားခြင်းဖြစ်ပြီး ဆာဗာမှ အပြီးတိုင် ဖျက်ခြင်း မဟုတ်သေးပါ။</p>
            <div>
              <p className="mb-1 font-bold text-[#791e30]">💾 စကားပြော အရန်သိမ်းဆည်းမှု ထုတ်ယူရန်</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => exportChat("txt")} className="rounded-lg bg-[#fff5e8] px-3 py-2 font-bold text-[#791e30]">📄 .txt ထုတ်ယူမည်</button>
                <button type="button" onClick={() => exportChat("json")} className="rounded-lg bg-[#fff5e8] px-3 py-2 font-bold text-[#791e30]">🗂️ .json ထုတ်ယူမည်</button>
              </div>
              <p className="mt-1 text-xs text-stone-400">ဒီဖုန်းမှာ ဖတ်ပြီးစာများ ({messages.length} စာ) သာ ပါဝင်မည်။ အဟောင်းစာများ လိုလျှင် အရင် အပေါ်သို့ scroll လုပ်ပြီး ထပ်ဖတ်ပါ။</p>
            </div>
            <div>
              <p className="mb-1 font-bold text-[#791e30]">🎨 အသွင်အပြင်</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" aria-pressed={pyTheme === "light"} onClick={() => changeAppearance("light", pyWallpaper)} className={`rounded-lg px-3 py-2 font-bold ${pyTheme === "light" ? "bg-[#791e30] text-white" : "bg-[#fff5e8] text-[#791e30]"}`}>☀️ အလင်း</button>
                <button type="button" aria-pressed={pyTheme === "dark"} onClick={() => changeAppearance("dark", pyWallpaper)} className={`rounded-lg px-3 py-2 font-bold ${pyTheme === "dark" ? "bg-[#791e30] text-white" : "bg-[#fff5e8] text-[#791e30]"}`}>🌙 အမှောင်</button>
              </div>
              <p className="mb-1 mt-2 font-bold text-[#791e30]">🖼️ နောက်ခံ</p>
              <div className="flex flex-wrap gap-2">
                {([["owl", "🦉 ဇီးကွက်"], ["plain", "⬜ ရိုးရိုး"], ["gradient", "🌈 အရောင်အဆင့်"]] as [PyWallpaper, string][]).map(([value, label]) => (
                  <button key={value} type="button" aria-pressed={pyWallpaper === value} onClick={() => changeAppearance(pyTheme, value)} className={`rounded-lg px-3 py-2 font-bold ${pyWallpaper === value ? "bg-[#791e30] text-white" : "bg-[#fff5e8] text-[#791e30]"}`}>{label}</button>
                ))}
              </div>
              <p className="mt-1 text-xs text-stone-400">ဒီဖုန်း ဘရောက်ဆာ တွင်သာ သိမ်းထားပြီး ဆက်သွယ်ရေး စာမျက်နှာများတွင်သာ သက်ရောက်သည်။</p>
            </div>
          </div>
        </div>
      )}

      {deleteConfirmOpen && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]" onClick={() => !deletingChat && setDeleteConfirmOpen(false)}>
          <div role="alertdialog" aria-label="စကားပြောခန်း ဖျက်ရန်" className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-base font-bold text-red-700">🗑️ စကားပြောခန်း ဖျက်မလား?</h2>
            <p className="mt-2 text-sm leading-6 text-stone-600">
              ဖျက်ရင် ဒီစကားပြောခန်း သင့်စာရင်းက ပျောက်မယ်။ တစ်ဖက်လူရဲ့ စာရင်းမှာတော့ ကျန်နေနိုင်ပါတယ်။
              {room.room_type === "group" && (myRole === "owner" || room.created_by === userId) ? " သင်က အုပ်စုပိုင်ရှင် ဖြစ်နေပါတယ် — ဖျက်ရင် သင်ပဲ အုပ်စုက ထွက်သွားပြီး ကျန်အဖွဲ့ဝင်များ ဆက်ရှိနေပါမယ်။" : ""}
            </p>
            <div className="mt-4 flex gap-2">
              <button type="button" disabled={deletingChat} onClick={() => setDeleteConfirmOpen(false)} className="flex-1 rounded-xl border border-[#eadcc8] p-3 text-sm font-bold text-[#791e30] disabled:opacity-50">မလုပ်တော့ပါ</button>
              <button type="button" disabled={deletingChat} onClick={() => void deleteChat()} className="flex-1 rounded-xl bg-red-600 p-3 text-sm font-bold text-white disabled:opacity-50">{deletingChat ? "ဖျက်နေသည်..." : "ဖျက်မည်"}</button>
            </div>
          </div>
        </div>
      )}

      {searchOpen && (
        <div className="border-b border-[#eadcc8] bg-white px-3 py-2">
          <div className="mx-auto max-w-2xl">
            <input
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ဒီ စကားပြော ထဲက စာရှာပါ..."
              className="w-full rounded-xl border border-[#eadcc8] bg-[#fffaf5] px-3 py-2 text-sm outline-none focus:border-[#b99558]"
            />
            {searchQuery.trim() && (() => {
              const keyword = searchQuery.trim().toLowerCase();
              const matches = visibleMessages.filter((message) =>
                !message.is_deleted &&
                `${message.content || ""} ${message.media_name || ""} ${messageText(message)}`.toLowerCase().includes(keyword)
              );
              return (
                <div className="mt-2 max-h-48 overflow-y-auto">
                  <p className="text-xs font-bold text-[#791e30]">တွေ့ရှိမှု {matches.length} ခု (ဖတ်ပြီးစာများထဲမှ)</p>
                  {matches.slice(-20).reverse().map((message) => (
                    <button key={message.id} type="button" onClick={() => scrollToMessage(message.id)} className="mt-1 block w-full truncate rounded-lg bg-[#fffaf5] px-3 py-2 text-left text-sm">
                      {messageText(message)}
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
            <span className="mx-auto block max-w-2xl truncate">📌 <b>ချိတ်ထားသောစာ:</b> {messageText(pinned)}</span>
          </button>
        ) : null;
      })()}

      <section
        ref={scrollRef}
        onScroll={handleScroll}
        className="relative isolate mx-auto min-h-0 w-full max-w-2xl flex-1 overflow-x-hidden overflow-y-auto px-3 py-4"
      >
        <OwlBackground />
        <div className="relative z-10 space-y-3">
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}
        {notice && (
          <div className="rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-800">
            {notice}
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

        {visibleMessages.length === 0 && (
          <div className="py-16 text-center">
            <div className="text-4xl">🦉</div>
            <p className="mt-3 font-bold text-[#791e30]">
              စကားစတင်ပြောဆိုလိုက်ပါ
            </p>
          </div>
        )}

        {visibleMessages.map((message, index) => {
          const mine = message.sender_id === userId;
          const previous = visibleMessages[index - 1];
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
              className={`flex w-full min-w-0 items-center gap-1.5 rounded-2xl ${highlightId === message.id ? "outline outline-2 outline-[#b99558]" : ""} ${mine ? "justify-end" : "justify-start"}`}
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
                <OwlReactionBar targetId={message.id} targetType="message" userId={userId} align="mine" />
              )}
              <div
                className={`min-w-0 rounded-2xl ${
                  stickerSrcOf(message)
                    ? "max-w-[78%] bg-transparent px-0 py-0 text-[#302326] shadow-none"
                    : message.media_path && (message.message_type === "image" || message.message_type === "video")
                      ? `max-w-[min(68%,232px)] p-1 shadow-sm ${mine ? "rounded-br-sm bg-[#791e30] text-white" : "rounded-bl-sm border border-[#eadcc8] bg-white text-[#302326]"}`
                      : `max-w-[78%] px-3 py-2 shadow-sm ${mine ? "rounded-br-sm bg-[#791e30] text-white" : "rounded-bl-sm border border-[#eadcc8] bg-white text-[#302326]"}`
                }`}
              >
                {room.room_type === "group" && !mine && (
                  <p className="mb-1 text-xs font-bold text-[#b99558]">
                    {senderNames[message.sender_id] || "အမည်မရှိ"}
                  </p>
                )}

                {message.reply_to && (
                  <div className="mb-2 max-w-full truncate rounded-lg bg-black/10 px-2 py-1 text-xs">
                    {(() => { const quoted = messages.find((m) => m.id === message.reply_to); return quoted ? messageText(quoted) : "ပြန်စာ"; })()}
                  </div>
                )}

                {!message.is_deleted && message.media_path && mediaUrls[message.id] && (
                  <div className="mb-1 max-w-full overflow-hidden rounded-xl">
                    {message.message_type === "image" && (
                      <button
                        type="button"
                        onClick={() => setViewerImage(mediaUrls[message.id])}
                        className="block max-w-full"
                      >
                        <img
                          src={mediaUrls[message.id]}
                          alt={message.media_name || "ဓာတ်ပုံ"}
                          className="block max-h-[280px] w-auto max-w-[min(220px,62vw)] rounded-xl object-contain"
                        />
                      </button>
                    )}

                    {message.message_type === "video" && (
                      <video
                        src={videoFrameSrc(mediaUrls[message.id])}
                        controls
                        muted
                        playsInline
                        preload="metadata"
                        onLoadedMetadata={seekVideoFrame}
                        onPlay={(event) => { event.currentTarget.muted = false; }}
                        className="block max-h-[280px] w-[min(220px,62vw)] max-w-full rounded-xl bg-black object-cover"
                      />
                    )}

                    {message.message_type === "audio" && (
                      <audio
                        src={mediaUrls[message.id]}
                        controls
                        className="w-full max-w-full"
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
                ) : stickerSrcOf(message) ? (
                  <img
                    src={stickerSrcOf(message) as string}
                    alt={`🦉 ${stickerLabel(stickerSrcOf(message))}`}
                    className="h-28 w-28 max-w-full object-contain"
                    draggable={false}
                  />
                ) : message.message_type === "text" ? (
                  <p className="whitespace-pre-wrap break-words text-sm [overflow-wrap:anywhere]">
                    {message.content}
                  </p>
                ) : message.message_type === "sticker" ? (
                  <p className="whitespace-pre-wrap break-words text-sm">🦉 {stickerLabel(message.content)}</p>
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
                          Google မြေပုံ ဖြင့် ဖွင့်ပါ
                        </span>
                      </a>
                    ) : null;
                  })()                ) : message.message_type === "contact" ? (
                  (() => {
                    try {
                      const contact = JSON.parse(message.content || "{}");
                      return (
                        <div className="rounded-xl border border-[#b99558] bg-[#fffaf5] p-3 text-sm text-[#791e30]">
                          <p className="font-bold">👤 အဆက်အသွယ် မျှဝေထားသည်</p>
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
                          <p className="font-bold">📰 {article.title || "ဆောင်းပါး ဖွင့်ရန်"}</p>
                          <p className="mt-1 break-all text-xs text-stone-500">{article.url}</p>
                          <p className="mt-2 text-xs font-bold">ဖတ်ရှုရန် ↗</p>
                        </a>
                      ) : null;
                    } catch { return null; }
                  })()
                ) : null}

                <div
                  className={`mt-1 flex justify-end text-[10px] ${
                    stickerSrcOf(message) ? "text-stone-400" : mine ? "text-[#f2dcae]" : "text-stone-400"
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

              </div>
              {!mine && !message.is_deleted && userId && (
                <OwlReactionBar targetId={message.id} targetType="message" userId={userId} align="other" />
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
          className="fixed bottom-[calc(env(safe-area-inset-bottom)+92px)] right-3 z-40 flex h-9 w-9 items-center justify-center rounded-full border border-[#b99558] bg-white text-base font-bold text-[#791e30] shadow-lg"
        >
          ↓
        </button>
      )}

      {(() => {
        const message = messages.find((item) => item.id === menuMessageId);
        if (!message || message.is_deleted) return null;
        const mine = message.sender_id === userId;
        const rowClass =
          "flex w-full items-center gap-3 px-4 py-3 text-left text-[15px] font-semibold text-[#fff7ea] transition hover:bg-white/10 active:bg-white/15";
        const iconClass = "w-6 shrink-0 text-center text-base leading-none";
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="စာ လုပ်ဆောင်ချက်များ"
            className="fixed inset-0 z-[85] flex items-center justify-center overflow-hidden bg-black/55 px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-[max(16px,env(safe-area-inset-top))] backdrop-blur-[2px]"
            onClickCapture={(event) => {
              // The long-press release click lands on this overlay; ignore
              // clicks in the first moments so it doesn't close instantly
              // or trigger a row under the finger.
              if (Date.now() - menuOpenedAtRef.current < 400) {
                event.preventDefault();
                event.stopPropagation();
              }
            }}
            onClick={() => setMenuMessageId("")}
            onContextMenu={(event) => event.preventDefault()}
          >
            <div
              className={`flex max-h-full w-full max-w-[320px] flex-col gap-3 overflow-y-auto overflow-x-hidden py-1 ${
                mine ? "items-end" : "items-start"
              }`}
              onClick={(event) => event.stopPropagation()}
            >
              {userId && (
                <OwlReactionBar
                  targetId={message.id}
                  targetType="message"
                  userId={userId}
                  variant="overlay"
                  onReacted={() => setMenuMessageId("")}
                />
              )}
              <div
                role="menu"
                aria-label="စာ လုပ်ဆောင်ချက်များ"
                className="w-[260px] max-w-full shrink-0 overflow-hidden rounded-2xl bg-[#2b2126]/95 py-1.5 shadow-[0_16px_44px_rgba(0,0,0,0.5)] ring-1 ring-white/10 backdrop-blur"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setReplyTo(message);
                    setMenuMessageId("");
                  }}
                  className={rowClass}
                >
                  <span className={iconClass}>↩</span>
                  ပြန်ဖြေရန်
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void openForward(message)}
                  className={rowClass}
                >
                  <span className={iconClass}>↪</span>
                  ထပ်ဆင့်ပို့ရန်
                </button>
                {((message.message_type === "text" && message.content) || message.message_type === "sticker") && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void copyMessage(message)}
                    className={rowClass}
                  >
                    <span className={iconClass}>⧉</span>
                    ကော်ပီကူးရန်
                  </button>
                )}
                {mine && message.message_type === "text" && !stickerSrcOf(message) && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setEditingId(message.id);
                      setEditDraft(message.content || "");
                      setMenuMessageId("");
                    }}
                    className={rowClass}
                  >
                    <span className={iconClass}>✎</span>
                    ပြင်ရန်
                  </button>
                )}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void toggleMessageFlag(message, "is_pinned")}
                  className={rowClass}
                >
                  <span className={iconClass}>📌</span>
                  {message.is_pinned ? "ချိတ်ဖြုတ်ရန်" : "ချိတ်ရန်"}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void toggleMessageFlag(message, "is_starred")}
                  className={rowClass}
                >
                  <span className={iconClass}>⭐</span>
                  {message.is_starred ? "ကြယ်ဖြုတ်ရန်" : "ကြယ်မှတ်ရန်"}
                </button>
                {!mine && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuMessageId("");
                      setReportTarget({ userId: message.sender_id, messageId: message.id });
                    }}
                    className={rowClass}
                  >
                    <span className={iconClass}>⚠️</span>
                    တိုင်ကြားရန်
                  </button>
                )}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void deleteForMe(message)}
                  className={rowClass}
                >
                  <span className={iconClass}>🗑</span>
                  ကိုယ့်အတွက်သာ ဖျက်ရန်
                </button>
                {mine && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuMessageId("");
                      void deleteMessage(message.id);
                    }}
                    className={`${rowClass} text-red-400`}
                  >
                    <span className={iconClass}>🗑</span>
                    ဖျက်ရန်
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {forwardMessage && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/50 p-3 sm:items-center" onClick={() => setForwardMessage(null)}>
          <div className="max-h-[80vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-4" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-bold text-[#791e30]">ဘယ် စကားပြော သို့ ပို့မလဲ</h2>
              <button type="button" onClick={() => setForwardMessage(null)} className="px-2 text-stone-500">✕</button>
            </div>
            {forwardLoading ? <p className="py-6 text-center text-sm text-stone-500">ယူနေသည်...</p>
              : forwardRooms.length === 0 ? <p className="py-6 text-center text-sm text-stone-500">အခြား စကားပြော မရှိသေးပါ။</p>
              : forwardRooms.map((target) => (
                <button key={target.id} type="button" onClick={() => void forwardTo(target.id)} className="mb-2 flex w-full items-center gap-3 rounded-xl border border-[#eadcc8] px-3 py-3 text-left font-bold text-[#302326]">
                  <span>{target.room_type === "group" ? "👥" : "🦉"}</span>
                  <span className="truncate">{target.title || (target.room_type === "group" ? "အုပ်စုစကားပြော" : "တိုက်ရိုက်စကားပြော")}</span>
                </button>
              ))}
          </div>
        </div>
      )}

      {reportTarget && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/50 p-3 sm:items-center" onClick={() => setReportTarget(null)}>
          <div className="w-full max-w-md rounded-2xl bg-white p-4" onClick={(e) => e.stopPropagation()}>
            <h2 className="mb-2 font-bold text-[#791e30]">⚠️ တိုင်ကြားရန်</h2>
            <textarea
              autoFocus
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="အကြောင်းရင်း ရေးပါ (ဥပမာ - အမှိုက်စာ၊ ရိုင်းစိုင်းသောစာ)"
              rows={3}
              className="w-full rounded-xl border border-[#eadcc8] bg-[#fffaf5] px-3 py-2 text-sm outline-none"
            />
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={() => void submitReport()} className="flex-1 rounded-xl bg-[#791e30] px-4 py-3 font-bold text-white">တိုင်ကြားချက် ပို့မည်</button>
              <button type="button" onClick={() => setReportTarget(null)} className="rounded-xl bg-stone-100 px-4 py-3 font-bold">ပယ်ဖျက်</button>
            </div>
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

      <footer className="shrink-0 border-t border-[#eadcc8] bg-white px-2 pb-[max(8px,env(safe-area-inset-bottom))] pt-2">
        {selectedFile && (
          <div className="mx-auto mb-3 w-full max-w-2xl rounded-2xl border border-[#b99558] bg-[#fffaf5] p-3">
            <div className="mb-2 flex items-center justify-between">
              <p className="font-bold text-[#791e30]">မပို့ခင် ကြိုကြည့်ရန်</p>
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
              <img src={previewUrl} alt="ဓာတ်ပုံ ကြိုကြည့်ရန်" className="max-h-64 w-auto rounded-xl object-contain" />
            )}

            {selectedFile.type.startsWith("video/") && (
              <video src={videoFrameSrc(previewUrl)} controls muted playsInline preload="metadata" onLoadedMetadata={seekVideoFrame} onPlay={(event) => { event.currentTarget.muted = false; }} className="max-h-64 w-full rounded-xl bg-black" />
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
                  {messageText(replyTo)}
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
            <div className="rounded-2xl border border-[#eadcc8] bg-[#fffaf5] p-2">
              <div className="grid grid-cols-8 gap-1">
                {EMOJIS.map((emoji) => (
                  <button key={emoji} type="button" onClick={() => { setDraft((value) => value + emoji); notifyTyping(); }} className="rounded-lg py-1 text-xl hover:bg-white">{emoji}</button>
                ))}
              </div>
              <p className="mb-1 mt-2 text-xs font-bold text-[#791e30]">🦉 ဇီးကွက် စတစ်ကာ</p>
              <div className="grid grid-cols-6 gap-1">
                {STICKERS.map((sticker) => (
                  <button
                    key={sticker.src}
                    type="button"
                    disabled={sending}
                    onClick={() => void sendSticker(sticker)}
                    aria-label={`စတစ်ကာ: ${sticker.label}`}
                    title={sticker.label}
                    className="rounded-xl p-1 hover:bg-white disabled:opacity-40"
                  >
                    <img src={sticker.src} alt={sticker.label} className="mx-auto h-14 w-14 object-contain" draggable={false} />
                    <span className="block truncate text-[10px] text-stone-500">{sticker.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="flex items-end gap-1.5">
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
              <div className="absolute bottom-full left-0 z-30 mb-2 w-[220px] max-w-[calc(100vw-24px)] overflow-hidden rounded-2xl border border-[#e7d7b8] bg-white shadow-xl">
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-sm font-bold text-[#791e30] hover:bg-[#fff5e8]"
                >
                  <span className="text-lg leading-none">🖼️</span>
                  ဓာတ်ပုံ
                </button>
                <div className="h-px bg-[#eadcc8]" />
                <button
                  type="button"
                  onClick={() => videoInputRef.current?.click()}
                  className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-sm font-bold text-[#791e30] hover:bg-[#fff5e8]"
                >
                  <span className="text-lg leading-none">🎬</span>
                  ဗီဒီယို
                </button>
                <div className="h-px bg-[#eadcc8]" />
                <button
                  type="button"
                  onClick={() => documentInputRef.current?.click()}
                  className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-sm font-bold text-[#791e30] hover:bg-[#fff5e8]"
                >
                  <span className="text-lg leading-none">📎</span>
                  ဖိုင်
                  <span className="ml-auto text-[11px] font-semibold text-stone-400">PDF / အသံ</span>
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setAttachmentMenuOpen((open) => !open)}
              aria-label="ဖိုင်တွဲရန်"
              aria-expanded={attachmentMenuOpen}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-[#b99558] text-lg font-bold text-[#791e30]"
            >
              {attachmentMenuOpen ? "×" : "＋"}
            </button>
          </div>
          <button type="button" onClick={() => setEmojiOpen((open) => !open)} aria-label="အီမိုဂျီ" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#b99558] text-base">😊</button>
          <button type="button" onClick={() => void startRecording()} disabled={recording || uploading} aria-label="အသံသွင်းရန်" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#b99558] text-base disabled:opacity-40">🎤</button>
          <textarea
            value={draft}
            onChange={(e) => { setDraft(e.target.value); notifyTyping(); }}
            placeholder="စာရေးပါ..."
            rows={1}
            maxLength={5000}
            className="max-h-28 min-h-10 min-w-0 flex-1 resize-none rounded-full border border-[#eadcc8] bg-[#fffaf5] px-3.5 py-2 text-sm leading-6 outline-none focus:border-[#b99558]"
          />

          <button
            type="submit"
            disabled={!draft.trim() || sending}
            className="h-10 shrink-0 rounded-full bg-[#791e30] px-3 text-sm font-bold text-[#e2c17d] disabled:opacity-40"
          >
            {sending ? "..." : "ပို့မည်"}
          </button>
          </div>
        </form>
      </footer>
    </main>
  );
}
