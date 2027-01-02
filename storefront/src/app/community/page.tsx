"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import OwlLoader from "@/components/owl-loader";
import { QRCodeSVG } from "qrcode.react";
import { notificationUrl } from "@/lib/notification-link";
import { getPushState, subscribeToPush, unsubscribeFromPush } from "@/lib/push";
import { useRouter } from "next/navigation";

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

type Channel = {
  id: string;
  title: string;
  username: string;
  description: string | null;
  avatar_path: string | null;
  visibility: string;
  owner_id: string;
  created_at: string;
  member_count: number;
  is_joined: boolean;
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

// ကူးယူထားသော ဖိတ်ခေါ်လင့်ခ် / ကုဒ် မှ ကုဒ်သက်သက်ကို ထုတ်ယူသည်။
function extractInviteCode(raw: string): string {
  const decode = (text: string) => {
    try { return decodeURIComponent(text); } catch { return text; }
  };
  const value = raw.trim();
  const prefixed = value.match(/pyinsara:(?:room|group|invite):([^\s]+)/i);
  if (prefixed) return decode(prefixed[1]);
  const param = value.match(/[?&](?:join|invite|code|invite_code)=([^&#\s]+)/i);
  if (param) return decode(param[1]);
  const pathMatch = value.match(/\/(?:rooms|invite|join)\/([^/?#\s]+)/i);
  if (pathMatch && (value.includes("://") || value.startsWith("/"))) {
    return decode(pathMatch[1]);
  }
  return value;
}

function QrIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M3 3h8v8H3V3zm2 2v4h4V5H5zM13 3h8v8h-8V3zm2 2v4h4V5h-4zM3 13h8v8H3v-8zm2 2v4h4v-4H5z" />
      <path d="M13 13h2v2h-2v-2zm4 0h4v2h-2v2h2v4h-4v-2h-2v-2h2v-2zm-4 4h2v4h-2v-4z" />
    </svg>
  );
}

export default function CommunityPage() {
  const [userId, setUserId] = useState("");
  const [rooms, setRooms] = useState<Room[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [allRoomMembers, setAllRoomMembers] = useState<Member[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
const [channels, setChannels] = useState<Channel[]>([]);
const [customerCode, setCustomerCode] = useState("");
const [showMyQR, setShowMyQR] = useState(false);
const [qrOpen, setQrOpen] = useState(false);
const [qrError, setQrError] = useState("");
const [qrFileScanning, setQrFileScanning] = useState(false);
const [qrCameraAttempt, setQrCameraAttempt] = useState(0);
const scannerRef = useRef<any>(null);
const qrGenerationRef = useRef(0);
const router = useRouter();
const [channelsLoading, setChannelsLoading] = useState(false);


  const [search, setSearch] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [showCreateMenu, setShowCreateMenu] = useState(false);
  const [owlSoundEnabled, setOwlSoundEnabled] = useState(true);
  const [pushOn, setPushOn] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushNote, setPushNote] = useState("");
  const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({});
  const [notifications, setNotifications] = useState<any[]>([]);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  // Phase 2: privacy + blocks + join-by-code (tolerant until SQL runs)
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [privacy, setPrivacy] = useState({ show_last_seen: true, show_read_receipts: true, show_profile_photo: true });
  const [blockedUsers, setBlockedUsers] = useState<{ id: string; name: string }[]>([]);
  const [joinCode, setJoinCode] = useState("");
  const [notice, setNotice] = useState("");
  const [menuRoomId, setMenuRoomId] = useState<string | null>(null);
  const [deleteRoomId, setDeleteRoomId] = useState<string | null>(null);
  const [deletingRoom, setDeletingRoom] = useState(false);
  const [hiddenRoomIds, setHiddenRoomIds] = useState<string[]>([]);
  const longPressTimer = useRef<number | null>(null);
  const suppressClickUntil = useRef(0);

  const [groupName, setGroupName] = useState("");
  const [groupDescription, setGroupDescription] = useState("");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function loadChannels(uid: string) {
  setChannelsLoading(true);

  const { data: profileData } = await supabase
    .from("profiles")
    .select("customer_code")
    .eq("id", uid)
    .maybeSingle();

  setCustomerCode(profileData?.customer_code || "");

  const { data, error: channelError } = await supabase
    .from("py_community_channels")
    .select("id,title,username,description,avatar_path,visibility,owner_id,created_at")
    .eq("is_active", true)
    .order("created_at", { ascending: false });

  if (channelError) {
    setError("ချန်နယ် ရယူမရပါ။ " + channelError.message);
    setChannels([]);
    setChannelsLoading(false);
    return;
  }

  const rows = data || [];
  const ids = rows.map((item) => item.id);

  if (ids.length === 0) {
    setChannels([]);
    setChannelsLoading(false);
    return;
  }

  // status column မရှိသေးလျှင် ၎င်းမပါဘဲ ပြန်ဖတ်သည် (tolerant)။
  let joinedRows: { channel_id: string; status?: string | null }[] = [];
  const joinedWithStatus = await supabase
    .from("py_community_channel_members")
    .select("channel_id,status")
    .eq("user_id", uid)
    .in("channel_id", ids);
  if (!joinedWithStatus.error) {
    joinedRows = (joinedWithStatus.data || []) as typeof joinedRows;
  } else {
    const joinedPlain = await supabase
      .from("py_community_channel_members")
      .select("channel_id")
      .eq("user_id", uid)
      .in("channel_id", ids);
    joinedRows = joinedPlain.data || [];
  }

  const { data: countData } = await supabase
    .from("py_community_channel_members")
    .select("channel_id")
    .in("channel_id", ids);
  const countResult = { data: countData };

  const statusByChannel = new Map(
    joinedRows.map((item) => [item.channel_id, item.status || "active"])
  );
  const joinedIds = new Set(joinedRows.map((item) => item.channel_id));

  const counts = new Map<string, number>();
  for (const item of countResult.data || []) {
    counts.set(item.channel_id, (counts.get(item.channel_id) || 0) + 1);
  }

  // သီးသန့်ချန်နယ်များကို အဖွဲ့ဝင် (pending အပါအဝင်) မဟုတ်လျှင် စာရင်းတွင် မပြပါ။
  setChannels(rows
    .map((item) => ({
      ...item,
      member_count: counts.get(item.id) || 0,
      is_joined: item.owner_id === uid || joinedIds.has(item.id),
      member_status: statusByChannel.get(item.id) || null,
    }))
    .filter((item) => item.visibility !== "private" || item.is_joined) as Channel[]);

  setChannelsLoading(false);
}

async function joinChannel(channel: Channel) {
  if (!userId) return;

  if (channel.owner_id === userId || channel.is_joined) {
    window.location.href = `/community/channels/${channel.id}`;
    return;
  }

  // သီးသန့်ချန်နယ်ကို ဖိတ်ခေါ်ချက်ဖြင့်သာ ဝင်နိုင်သည်။
  if (channel.visibility === "private") {
    setError("သီးသန့်ချန်နယ်ဖြစ်သောကြောင့် တိုက်ရိုက် စာရင်းသွင်းမရပါ။");
    return;
  }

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

  const { data: joinData, error: rpcError } = await supabase.rpc(
    "py_community_join_channel",
    { p_channel_id: channel.id }
  );

  if (!rpcError) {
    const status =
      typeof joinData === "string" ? joinData
      : (joinData as { status?: string } | null)?.status;
    if (status === "pending") {
      setNotice("ဝင်ခွင့်တောင်းဆိုထားပါသည်။ အတည်ပြုပြီးမှ ချန်နယ် အကြောင်းအရာများကို ကြည့်နိုင်ပါမည်။");
    }
    await loadChannels(userId);
    return;
  }

  if (!isMissingRpc(rpcError)) {
    if (rpcError.message.toLowerCase().includes("duplicate")) {
      await loadChannels(userId);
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
    } else {
      setNotice("ဝင်ခွင့်တောင်းဆိုထားပါသည်။ အတည်ပြုပြီးမှ ချန်နယ် အကြောင်းအရာများကို ကြည့်နိုင်ပါမည်။");
    }
  } else {
    const plainInsert = await supabase
      .from("py_community_channel_members")
      .insert(baseRow);
    joinError = plainInsert.error;
  }

  if (joinError && !joinError.message.toLowerCase().includes("duplicate")) {
    setError("စာရင်းသွင်းမရပါ။ " + joinError.message);
    return;
  }

  await loadChannels(userId);
}

async function leaveChannel(channel: Channel) {
  if (!userId || channel.owner_id === userId) return;

  const { error: leaveError } = await supabase
    .from("py_community_channel_members")
    .delete()
    .eq("channel_id", channel.id)
    .eq("user_id", userId);

  if (leaveError) {
    setError("ချန်နယ် မှထွက်မရပါ။ " + leaveError.message);
    return;
  }

  await loadChannels(userId);
}

async function findAndStartChat(decoded: string) {
  const value = decoded.trim();
  const uuidMatch = value.match(/^pyinsara:user:([0-9a-f-]{36})$/i);
  const customerMatch = value.match(/^pyinsara:customer:(PY-\d+)$/i);
  const rawCustomerCode = value.match(/^PY-\d+$/i);

  setQrOpen(false);
  setError("");

  let query = supabase.from("profiles").select("id");

  if (uuidMatch) {
    query = query.eq("id", uuidMatch[1]);
  } else if (customerMatch) {
    query = query.ilike("customer_code", customerMatch[1]);
  } else if (rawCustomerCode) {
    query = query.ilike("customer_code", rawCustomerCode[0]);
  } else {
    setError("ပဉ္စရာ QR ကုဒ် မမှန်ပါ။");
    return;
  }

  const { data, error: lookupError } = await query.maybeSingle();

  if (lookupError || !data) {
    setError("ဒီ QR ပိုင်ရှင်ကို ရှာမတွေ့ပါ။");
    return;
  }

  if (data.id === userId) {
    setError("ကိုယ့် QR ကိုယ် ပြန်ဖတ်လို့မရပါ။");
    return;
  }

  try {
    const { data: roomId, error: chatError } = await supabase.rpc(
      "py_community_create_direct_chat",
      { p_target_id: data.id }
    );

    if (chatError) throw chatError;
    if (!roomId) throw new Error("စကားပြော ခန်း ID မရရှိပါ။");

    router.push(`/community/rooms/${roomId}`);
  } catch (err) {
    setError("စကားပြော ဖွင့်မရပါ။ " + (err instanceof Error ? err.message : ""));
  }
}

const loadCommunity = useCallback(async () => {
    const { data: auth } = await supabase.auth.getUser();

    if (!auth.user) {
      window.location.href = "/login";
      return;
    }

    const uid = auth.user.id;
    setUserId(uid);
    try {
      const { data: priv, error: privError } = await supabase.from("profiles")
        .select("show_last_seen,show_read_receipts,show_profile_photo").eq("id", uid).maybeSingle();
      if (!privError && priv) setPrivacy({
        show_last_seen: (priv as any).show_last_seen !== false,
        show_read_receipts: (priv as any).show_read_receipts !== false,
        show_profile_photo: (priv as any).show_profile_photo !== false,
      });
    } catch {}
    try {
      const { data: blockRows, error: blockError } = await supabase.from("py_community_blocks")
        .select("blocked_id").eq("blocker_id", uid);
      if (!blockError && blockRows?.length) {
        const ids = blockRows.map((r: any) => r.blocked_id);
        const { data: profs } = await supabase.from("profiles")
          .select("id,full_name,username").in("id", ids);
        const nameById = new Map((profs || []).map((pr: any) => [pr.id, pr.full_name || pr.username || "အမည်မရှိ"]));
        setBlockedUsers(ids.map((id: string) => ({ id, name: nameById.get(id) || "အမည်မရှိ" })));
      } else if (!blockError) setBlockedUsers([]);
    } catch {}
    await loadChannels(uid);

    const { data: myMembers, error: memberError } = await supabase
      .from("py_community_members")
      .select("room_id,user_id,role,is_archived,is_pinned,is_muted")
      .eq("user_id", uid);

    if (memberError) {
      setError("အဖွဲ့ဝင် အချက်အလက် ရယူမရပါ။ " + memberError.message);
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
      setError("စကားပြော ခန်း ရယူမရပါ။ " + roomError.message);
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
      setError("စာ ရယူမရပါ။ " + messageError.message);
    }

    setMessages((messageData || []) as Message[]);

    // Phase 1: tolerant queries — columns may not exist in live DB yet.
    try {
      const { data: readRows, error: readError } = await supabase
        .from("py_community_members")
        .select("room_id,last_read_at")
        .eq("user_id", uid)
        .limit(100);
      if (!readError && readRows) {
        const readMap = (() => { try { return JSON.parse(localStorage.getItem("pyinsara-read-rooms") || "{}"); } catch { return {}; } })();
        const counts = await Promise.all(readRows.map(async (row: any) => {
          // Effective read time = latest of server last_read_at and the
          // local mark written when the room was opened. Local mark has
          // no expiry: server update can fail (RLS / receipts off), and
          // the badge must still stay cleared after returning.
          const local = readMap[row.room_id] ? new Date(readMap[row.room_id]).getTime() : 0;
          const server = row.last_read_at ? new Date(row.last_read_at).getTime() : 0;
          const effective = Math.max(local, server);
          let query = supabase
            .from("py_community_messages")
            .select("id", { count: "exact", head: true })
            .eq("room_id", row.room_id)
            .neq("sender_id", uid)
            .eq("is_deleted", false);
          if (effective) query = query.gt("created_at", new Date(effective).toISOString());
          const { count, error: countError } = await query;
          return [row.room_id, countError ? 0 : (count || 0)] as const;
        }));
        setUnreadCounts(Object.fromEntries(counts));
      } else {
        setUnreadCounts({});
      }
    } catch {
      setUnreadCounts({});
    }

    try {
      let result = await supabase
        .from("py_community_notifications")
        .select("*")
        .eq("recipient_id", uid)
        .order("created_at", { ascending: false })
        .limit(30);
      if (result.error) {
        result = await supabase
          .from("py_community_notifications")
          .select("*")
          .eq("recipient_id", uid)
          .limit(30);
      }
      setNotifications(result.error ? [] : (result.data || []));
    } catch {
      setNotifications([]);
    }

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
      const profileResults = await Promise.all(
        otherIds.map(async (id) => {
          const { data, error } = await supabase.rpc(
            "py_community_lookup_qr_user",
            { p_qr: `pyinsara:user:${id}` }
          );
          return {
            data: Array.isArray(data) ? data[0] : data,
            error,
          };
        })
      );

      const profileError = profileResults.find((item) => item.error)?.error;
      if (profileError) {
        setError("ပရိုဖိုင် ရယူမရပါ။ " + profileError.message);
      }

      setProfiles(
        profileResults
          .map((item) => item.data)
          .filter(Boolean) as Profile[]
      );
    } else {
      setProfiles([]);
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    if (!qrOpen) return;

    let cancelled = false;
    const generation = ++qrGenerationRef.current;
    let scanner: any = null;

    async function openCamera() {
      try {
        const { Html5Qrcode } = await import("html5-qrcode");
        if (cancelled || generation !== qrGenerationRef.current) return;

        scanner = new Html5Qrcode("pyinsara-community-qr-reader");
        scannerRef.current = scanner;

        await scanner.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 230, height: 230 } },
          async (decoded: string) => {
            if (cancelled || generation !== qrGenerationRef.current) return;
            qrGenerationRef.current += 1;
            try {
              await scanner.stop();
            } catch {}
            try { scanner.clear(); } catch {}
            if (scannerRef.current === scanner) scannerRef.current = null;
            await findAndStartChat(decoded);
          },
          () => {}
        );

        if (cancelled || generation !== qrGenerationRef.current) {
          try { await scanner.stop(); } catch {}
          try { scanner.clear(); } catch {}
          if (scannerRef.current === scanner) scannerRef.current = null;
        }
      } catch {
        if (!cancelled && generation === qrGenerationRef.current) {
          setQrError("ကင်မရာ ဖွင့်မရပါ။ App ဆက်တင်မှာ ကင်မရာ ခွင့်ပြုချက် ဖွင့်ပေးပါ။ မရသေးရင် QR ပုံတင်ပြီး ဖတ်နိုင်ပါသည်။");
        }
      }
    }

    void openCamera();

    return () => {
      cancelled = true;
      qrGenerationRef.current += 1;
      const activeScanner = scannerRef.current;
      scannerRef.current = null;
      if (activeScanner) {
        activeScanner.stop().catch(() => {}).finally(() => {
          try { activeScanner.clear(); } catch {}
        });
      }
    };
  }, [qrOpen, qrCameraAttempt]);

  async function scanQrImage(file: File | undefined) {
    if (!file || qrFileScanning) return;
    const generation = ++qrGenerationRef.current;
    setQrFileScanning(true);
    setQrError("");
    const activeScanner = scannerRef.current;
    scannerRef.current = null;
    if (activeScanner) {
      try { await activeScanner.stop(); } catch {}
      try { activeScanner.clear(); } catch {}
    }
    let scanner: any = null;
    try {
      const { Html5Qrcode } = await import("html5-qrcode");
      if (generation !== qrGenerationRef.current) return;
      scanner = new Html5Qrcode("pyinsara-community-qr-reader");
      scannerRef.current = scanner;
      const decoded = await scanner.scanFile(file, false);
      if (generation !== qrGenerationRef.current) return;
      try { scanner.clear(); } catch {}
      if (scannerRef.current === scanner) scannerRef.current = null;
      await findAndStartChat(decoded);
    } catch {
      if (generation === qrGenerationRef.current) {
        setQrError("QR ပုံထဲမှာ QR ကုဒ် မတွေ့ပါ။ ပုံ ရှင်းရှင်းလင်းလင်း ဖြစ်အောင် ပြန်တင်ကြည့်ပါ။");
      }
    } finally {
      if (scanner && scannerRef.current === scanner) scannerRef.current = null;
      setQrFileScanning(false);
    }
  }

  useEffect(() => {
    setOwlSoundEnabled(window.localStorage.getItem("pyinsara-community-owl-sound") !== "off");
    try {
      const hidden = JSON.parse(window.localStorage.getItem("pyinsara-hidden-rooms") || "[]");
      if (Array.isArray(hidden)) setHiddenRoomIds(hidden.filter((id) => typeof id === "string"));
    } catch {}
  }, []);

  useEffect(() => {
    if (!menuRoomId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuRoomId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuRoomId]);

  useEffect(() => {
    void getPushState().then((state) => setPushOn(state.subscribed));
  }, []);

  async function togglePush() {
    if (pushBusy) return;
    setPushBusy(true); setPushNote("");
    if (pushOn) {
      await unsubscribeFromPush();
      setPushOn(false);
      setPushNote("ဖုန်း အသိပေးချက် ပိတ်ထားပါပြီ။");
    } else {
      const result = await subscribeToPush();
      if (result.ok) {
        setPushOn(true);
        setPushNote("ဖုန်း အသိပေးချက် ဖွင့်ထားပါပြီ။");
      } else if (result.reason === "permission-denied") {
        setPushNote("ဖုန်း ဆက်တင်မှာ အသိပေးချက် ခွင့်ပြုချက် ဖွင့်ပေးပါ။");
      } else if (result.reason === "not-configured" || result.reason === "not-ready") {
        setPushNote("အသိပေးချက် စနစ် ပြင်ဆင်နေဆဲပါ။ ခဏနေမှ ပြန်စမ်းပါ။");
      } else {
        setPushNote("ဒီဖုန်း/ဘရောက်ဆာမှာ အသိပေးချက် မရသေးပါ။");
      }
    }
    setPushBusy(false);
  }

  function toggleOwlSound() {
    const next = !owlSoundEnabled;
    setOwlSoundEnabled(next);
    window.localStorage.setItem("pyinsara-community-owl-sound", next ? "on" : "off");
  }

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const code = params.get("join") || params.get("invite") || params.get("code");
      if (code) setJoinCode(code);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    const refreshFromRealtime = () => { void loadCommunity(); };
    window.addEventListener("pyinsara:data-changed", refreshFromRealtime);
    const onRead = (e: Event) => { const rid = (e as CustomEvent).detail?.roomId; if (rid) setUnreadCounts((prev) => ({ ...prev, [rid]: 0 })); };
    window.addEventListener("pyinsara:room-read", onRead);
    const onFocus = () => { void loadCommunity(); };
    window.addEventListener("focus", onFocus);
    return () => { window.removeEventListener("pyinsara:data-changed", refreshFromRealtime); window.removeEventListener("pyinsara:room-read", onRead); window.removeEventListener("focus", onFocus); };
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

  const visibleChannels = useMemo(() => {
  const keyword = search.trim().toLowerCase();
  return channels.filter((channel) =>
    `${channel.title} ${channel.username} ${channel.description || ""}`
      .toLowerCase()
      .includes(keyword)
  );
}, [channels, search]);

const visibleRooms = useMemo(() => {
    return rooms
      .filter((room) => {
        const member = members.find((m) => m.room_id === room.id);

        if (!member) return false;
        if (hiddenRoomIds.includes(room.id)) return false;
        if (member.is_archived !== showArchived) return false;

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

        if (a.room_type !== b.room_type) {
          return a.room_type === "direct" ? -1 : 1;
        }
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
    search,
    showArchived,
    latestMessages,
    hiddenRoomIds,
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
      setError("အုပ်စု ဖန်တီးမရပါ။ " + (roomError?.message || ""));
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
      setError("အုပ်စု အဖွဲ့ဝင် ထည့်မရပါ။ " + memberError.message);
      setSaving(false);
      return;
    }

    setGroupName("");
    setGroupDescription("");
    setShowCreate(false);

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

  async function toggleMute(roomId: string, current: boolean) {
    const { error } = await supabase
      .from("py_community_members")
      .update({ is_muted: !current })
      .eq("room_id", roomId)
      .eq("user_id", userId);
    if (error) {
      setError(error.message);
      return;
    }
    await loadCommunity();
  }

  async function deleteChat(roomId: string) {
    if (!userId || deletingRoom) return;
    setDeletingRoom(true);
    setError("");
    // Hide loaded messages for me first (tolerant if table/SQL missing).
    try {
      const rows = messages
        .filter((m) => m.room_id === roomId)
        .map((m) => ({ user_id: userId, message_id: m.id }));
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
        const hidden = Array.from(new Set([...hiddenRoomIds, roomId]));
        window.localStorage.setItem("pyinsara-hidden-rooms", JSON.stringify(hidden));
        setHiddenRoomIds(hidden);
      } catch {}
      setNotice("စကားပြောခန်းကို ဒီဖုန်းစာရင်းက ဖျောက်ထားလိုက်ပါပြီ။ ဆာဗာမှ ဖျက်ခွင့် မရသေးပါ။");
    } else {
      setNotice("စကားပြောခန်း ဖျက်ပြီးပါပြီ။");
    }
    setRooms((prev) => prev.filter((r) => r.id !== roomId));
    setMembers((prev) => prev.filter((m) => m.room_id !== roomId));
    setAllRoomMembers((prev) => prev.filter((m) => m.room_id !== roomId));
    setMessages((prev) => prev.filter((m) => m.room_id !== roomId));
    setDeleteRoomId(null);
    setMenuRoomId(null);
    setDeletingRoom(false);
  }

  function startLongPress(roomId: string) {
    cancelLongPress();
    longPressTimer.current = window.setTimeout(() => {
      suppressClickUntil.current = Date.now() + 600;
      setMenuRoomId(roomId);
    }, 500);
  }

  function cancelLongPress() {
    if (longPressTimer.current !== null) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  }

  async function togglePrivacy(field: keyof typeof privacy) {
    const next = { ...privacy, [field]: !privacy[field] };
    setPrivacy(next);
    try {
      const { error } = await supabase.from("profiles")
        .update({ [field]: next[field] }).eq("id", userId);
      if (error) throw error;
      setNotice("ကိုယ်ရေးကိုယ်တာ ဆက်တင် သိမ်းပြီးပါပြီ။");
    } catch {
      setPrivacy(privacy);
      setError("ဆက်တင် သိမ်းမရသေးပါ။ ဒေတာဘေ့စ် ပြင်ဆင်ပြီးမှ အလုပ်လုပ်ပါမည်။");
    }
  }

  async function unblockUser(targetId: string) {
    try {
      const { error } = await supabase.from("py_community_blocks")
        .delete().eq("blocker_id", userId).eq("blocked_id", targetId);
      if (error) throw error;
      setBlockedUsers((prev) => prev.filter((u) => u.id !== targetId));
      setNotice("ပိတ်ဆို့မှု ဖြုတ်လိုက်ပါပြီ။");
    } catch {
      setError("ပိတ်ဆို့မှု ဖြုတ်မရသေးပါ။ ဒေတာဘေ့စ် ပြင်ဆင်ပြီးမှ အလုပ်လုပ်ပါမည်။");
    }
  }

  async function joinGroupByCode() {
    const code = extractInviteCode(joinCode);
    if (!code || !userId) return;
    try {
      const { data, error } = await supabase.rpc(
        "py_community_accept_room_invite",
        { p_code: code }
      );
      if (!error) {
        const result = Array.isArray(data) ? data[0] : data;
        const roomId =
          typeof result === "string" ? result
          : (result as { room_id?: string; id?: string } | null)?.room_id ||
            (result as { room_id?: string; id?: string } | null)?.id;
        setJoinCode("");
        setNotice("အုပ်စု သို့ ဝင်ပြီးပါပြီ။");
        await loadCommunity();
        if (roomId) router.push(`/community/rooms/${roomId}`);
        return;
      }
      // RPC မရှိသေးမှသာ ကုဒ် (room id) ဖြင့် တိုက်ရိုက် insert လုပ်သည်။
      if (!isMissingRpc(error)) throw error;
      const { error: insertError } = await supabase.from("py_community_members")
        .insert({ room_id: code, user_id: userId, role: "member" });
      if (insertError && !insertError.message.toLowerCase().includes("duplicate")) {
        throw insertError;
      }
      setJoinCode("");
      setNotice("အုပ်စု သို့ ဝင်ပြီးပါပြီ။");
      await loadCommunity();
      router.push(`/community/rooms/${code}`);
    } catch {
      setError("ကုဒ်ဖြင့် အုပ်စု ဝင်မရပါ။ ကုဒ် မှန်/မမှန် စစ်ပါ။");
    }
  }

  const unreadNotificationCount = notifications.filter((item) =>
    item.is_read === false || ("read_at" in item && !item.read_at)
  ).length;

  async function openNotifications() {
    const next = !notificationsOpen;
    setNotificationsOpen(next);
    if (!next || !userId) return;
    // Mark read tolerantly: column name is not in repo, try known conventions.
    try {
      const { error } = await supabase
        .from("py_community_notifications")
        .update({ is_read: true })
        .eq("recipient_id", userId)
        .eq("is_read", false);
      if (error) {
        await supabase
          .from("py_community_notifications")
          .update({ read_at: new Date().toISOString() })
          .eq("recipient_id", userId)
          .is("read_at", null);
      }
    } catch {}
    setNotifications((previous) => previous.map((item) => ({
      ...item,
      is_read: true,
      read_at: item.read_at || new Date().toISOString(),
    })));
  }

  function notificationText(item: any) {
    return item.title || item.body || item.message || item.content ||
      (item.type ? `အသိပေးချက်: ${item.type}` : "အသိပေးချက်အသစ် ရရှိထားသည်");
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
    if (
      message.message_type === "sticker" ||
      /^\[\[sticker:\/owls\/[a-z]+\.webp\]\]$/.test((message.content || "").trim())
    ) return "🦉 စတစ်ကာ";

    return message.content || "စာအသစ်";
  }

  function formatTime(value: string) {
    return new Date(value).toLocaleTimeString("my-MM", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  const menuRoom = rooms.find((room) => room.id === menuRoomId) || null;
  const menuMember = members.find((m) => m.room_id === menuRoomId) || null;

  if (loading) {
    return (
      <OwlLoader className="min-h-screen bg-[#fffaf5]" />
    );
  }

  return (
    <main className="py-community min-h-screen bg-[#fffaf5] pb-24 text-[#302326]">
      <header className="sticky top-0 z-20 border-b border-[#eadcc8] bg-[#791e30] px-3 pb-3 pt-3 text-white shadow-sm">
        <div className="mx-auto flex max-w-2xl items-center gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <img
              src="/pyinsara-logo.jpg"
              alt="Pyinsara"
              className="h-10 w-10 shrink-0 rounded-xl border border-[#e2c17d] bg-white object-contain p-1"
            />

            <div className="min-w-0">
              <h1 className="truncate text-lg font-bold leading-tight">ဆက်သွယ်ရေး</h1>
              <p className="truncate text-[11px] leading-tight text-[#f2dcae]">ပဉ္စရာ</p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => void openNotifications()}
              aria-label="အသိပေးချက်များ"
              className="relative flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-white/10 text-sm"
            >
              🔔
              {unreadNotificationCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                  {unreadNotificationCount > 99 ? "99+" : unreadNotificationCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setPrivacyOpen((open) => !open)}
              aria-label="ကိုယ်ရေးကိုယ်တာ ဆက်တင်"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-white/10 text-sm"
            >
              ⚙️
            </button>
          </div>
        </div>

        <div className="mx-auto mt-2.5 flex max-w-2xl flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowMyQR(true)}
            className="flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-[#e2c17d] px-3 text-xs font-bold text-[#4a1721]"
          >
            <QrIcon className="h-4 w-4" />
            ကျွန်ုပ်၏ QR
          </button>
          <button
            type="button"
            onClick={() => setShowArchived(!showArchived)}
            aria-pressed={showArchived}
            className={`flex h-8 shrink-0 items-center rounded-full border px-3 text-xs font-semibold ${showArchived ? "border-[#e2c17d] bg-[#e2c17d] text-[#4a1721]" : "border-white/25 bg-white/10"}`}
          >
            {showArchived ? "← စကားပြော" : "📦 သိမ်းထားသည်"}
          </button>
        </div>

        {notificationsOpen && (
          <div className="mx-auto mt-3 max-h-72 max-w-2xl overflow-y-auto rounded-2xl bg-white p-3 text-[#302326]">
            <p className="mb-2 text-sm font-bold text-[#791e30]">🔔 အသိပေးချက်များ</p>
            {notifications.length === 0 ? (
              <p className="py-4 text-center text-sm text-stone-500">အသိပေးချက် မရှိသေးပါ။</p>
            ) : notifications.map((item, index) => (
              <button type="button" key={item.id || index} onClick={() => { setNotificationsOpen(false); router.push(notificationUrl(item)); }} className="block w-full border-b border-[#f1e8dd] py-2 text-left last:border-0">
                <p className="text-sm">{notificationText(item)}</p>
                {item.created_at && (
                  <p className="mt-0.5 text-[11px] text-stone-400">
                    {new Date(item.created_at).toLocaleString("my-MM")}
                  </p>
                )}
              </button>
            ))}
          </div>
        )}

        {privacyOpen && (
          <div className="mx-auto mt-3 max-w-2xl rounded-2xl bg-white p-3 text-[#302326]">
            <p className="mb-2 text-sm font-bold text-[#791e30]">⚙️ ဆက်တင်</p>
            <label className="flex items-center gap-2 border-b border-[#f1e8dd] py-2">
              <span className="min-w-0 flex-1 text-sm leading-snug">🔔 ဖုန်း အသိပေးချက်</span>
              <input
                type="checkbox"
                checked={pushOn}
                disabled={pushBusy}
                onChange={() => void togglePush()}
                aria-label="ဖုန်း အသိပေးချက် ဖွင့်/ပိတ်"
                className="h-5 w-5 shrink-0 accent-[#791e30]"
              />
            </label>
            <label className="flex items-center gap-2 border-b border-[#f1e8dd] py-2">
              <span className="min-w-0 flex-1 text-sm leading-snug">🦉 ဇီးကွက်အသံ</span>
              <input
                type="checkbox"
                checked={owlSoundEnabled}
                onChange={toggleOwlSound}
                aria-label="ဇီးကွက်အသံ ဖွင့်/ပိတ်"
                className="h-5 w-5 shrink-0 accent-[#791e30]"
              />
            </label>
            {pushNote && <p className="py-1 text-xs text-stone-500">{pushNote}</p>}
            {([
              ["show_last_seen", "လိုင်းပေါ်ရှိမှု ပြရန်"],
              ["show_read_receipts", "ဖတ်ပြီးကြောင်း ✓✓ ပြရန်"],
              ["show_profile_photo", "ကိုယ်ပိုင်ဓာတ်ပုံ ပြရန်"],
            ] as [keyof typeof privacy, string][]).map(([field, label]) => (
              <label key={field} className="flex items-center gap-2 border-b border-[#f1e8dd] py-2 last:border-0">
                <span className="min-w-0 flex-1 text-sm leading-snug">{label}</span>
                <input type="checkbox" checked={privacy[field]} onChange={() => void togglePrivacy(field)} className="h-5 w-5 shrink-0 accent-[#791e30]" />
              </label>
            ))}
            <p className="mb-1 mt-3 text-sm font-bold text-[#791e30]">🚫 ပိတ်ဆို့ထားသူများ ({blockedUsers.length})</p>
            {blockedUsers.length === 0
              ? <p className="py-1 text-sm text-stone-500">ပိတ်ဆို့ထားသူ မရှိသေးပါ။</p>
              : blockedUsers.map((blocked) => (
                <div key={blocked.id} className="flex items-center gap-2 py-1">
                  <span className="flex-1 truncate text-sm">{blocked.name}</span>
                  <button type="button" onClick={() => void unblockUser(blocked.id)} className="rounded-lg bg-[#fff5e8] px-3 py-1 text-sm font-bold text-[#791e30]">ဖြုတ်ရန်</button>
                </div>
              ))}
            <p className="mb-1 mt-3 text-sm font-bold text-[#791e30]">🔗 ဖိတ်ခေါ်ကုဒ်ဖြင့် အုပ်စု ဝင်ရန်</p>
            <div className="flex gap-2">
              <input value={joinCode} onChange={(e) => setJoinCode(e.target.value)} placeholder="ဖိတ်ခေါ်ကုဒ် ထည့်ပါ" className="min-w-0 flex-1 rounded-xl border border-[#eadcc8] bg-[#fffaf5] px-3 py-2 text-sm outline-none" />
              <button type="button" onClick={() => void joinGroupByCode()} className="rounded-xl bg-[#791e30] px-3 py-2 text-sm font-bold text-white">ဝင်ရန်</button>
            </div>
          </div>
        )}

        <div className="mx-auto mt-2.5 max-w-2xl">
          <div className="flex h-11 items-center gap-1 overflow-hidden rounded-full bg-white p-1">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="စကားပြော၊ အုပ်စု၊ ချန်နယ် ရှာဖွေပါ..."
              style={{ border: "none", background: "transparent", boxShadow: "none" }}
              className="min-w-0 flex-1 px-3 py-1.5 text-sm text-[#302326] outline-none placeholder:text-stone-400"
            />
            <button
              type="button"
              onClick={() => {
                setError("");
                setQrError("");
                setQrOpen(true);
              }}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#791e30] text-[#e2c17d]"
              aria-label="QR ဖတ်ရန်"
              title="QR ဖတ်ရန်"
            >
              <QrIcon className="h-5 w-5" />
            </button>
          </div>
        </div>

      </header>

      <div className="mx-auto max-w-2xl px-4 pt-4">
        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}
        {notice && (
          <div className="mb-4 rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-800">
            {notice}
          </div>
        )}

        {(
          <>
            <div className="mb-3 flex items-center justify-end">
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
                  အုပ်စုအသစ်ဖန်တီးပြီး စတင်အသုံးပြုနိုင်ပါတယ်။
                </p>
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-[#eadcc8] bg-white">
                {visibleRooms.map((room, index) => {
                  const member = members.find(
                    (m) => m.room_id === room.id
                  );

                  const message = latestMessages.get(room.id);

                  const showHeading = index === 0 || visibleRooms[index - 1].room_type !== room.room_type;
                  return (
                    <div key={room.id} className="contents">
                    {showHeading && (
                      <p className="border-b border-[#f1e8dd] bg-[#fffaf5] px-3 py-1.5 text-xs font-bold text-[#791e30]">
                        {room.room_type === "group" ? "👥 အုပ်စု" : "💬 စကားပြော"}
                      </p>
                    )}
                    <div
                      onPointerDown={() => startLongPress(room.id)}
                      onPointerUp={cancelLongPress}
                      onPointerLeave={cancelLongPress}
                      onPointerCancel={cancelLongPress}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        cancelLongPress();
                        suppressClickUntil.current = Date.now() + 600;
                        setMenuRoomId(room.id);
                      }}
                      className="flex select-none items-center gap-2.5 border-b border-[#f1e8dd] px-3 py-2.5 last:border-0 [-webkit-touch-callout:none]"
                    >
                      <Link
                        href={`/community/rooms/${room.id}`}
                        prefetch
                        onClick={(e) => {
                          if (Date.now() < suppressClickUntil.current) { e.preventDefault(); return; }
                          setUnreadCounts((prev) => ({ ...prev, [room.id]: 0 }));
                          try { const k = "pyinsara-read-rooms"; const m = JSON.parse(localStorage.getItem(k) || "{}"); m[room.id] = new Date().toISOString(); localStorage.setItem(k, JSON.stringify(m)); } catch {}
                        }}
                        className="flex min-w-0 flex-1 items-center gap-3"
                      >
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#791e30] text-xl text-[#e2c17d]">
                          {room.room_type === "group" ? "👥" : "🦉"}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <p className="truncate text-[15px] font-bold text-[#302326]">
                              {roomTitle(room)}
                            </p>

                          </div>

                          <p className="mt-0.5 truncate text-[13px] text-stone-500">
                            {message?.sender_id === userId ? "သင်: " : ""}
                            {messagePreview(room.id)}
                          </p>
                        </div>

                      </Link>

                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span className="text-[11px] leading-none text-stone-400">
                          {message ? formatTime(message.created_at) : ""}
                        </span>
                        <div className="flex items-center gap-0.5">
                          {(unreadCounts[room.id] || 0) > 0 && (
                            <span className="mr-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#791e30] px-1 text-[10px] font-bold text-white">
                              {unreadCounts[room.id] > 99 ? "99+" : unreadCounts[room.id]}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {!showArchived && (
          <section className="mt-4 overflow-hidden rounded-2xl border border-[#eadcc8] bg-white">
            <div className="flex items-center justify-between border-b border-[#f1e8dd] bg-[#fffaf5] px-3 py-1.5">
              <p className="text-xs font-bold text-[#791e30]">📢 ချန်နယ်</p>
              <span className="text-[11px] text-stone-500">{visibleChannels.length} ခု</span>
            </div>

            {channelsLoading ? (
              <p className="px-3 py-6 text-center text-sm text-stone-500">ချန်နယ်များ ရယူနေသည်...</p>
            ) : visibleChannels.length === 0 ? (
              <div className="px-3 py-6 text-center">
                <p className="text-sm font-bold text-[#791e30]">ချန်နယ် မရှိသေးပါ</p>
                <Link href="/community/channels/create" className="mt-2 inline-block rounded-lg bg-[#791e30] px-3 py-2 text-xs font-bold text-white">
                  ချန်နယ်အသစ် ဖန်တီးရန်
                </Link>
              </div>
            ) : visibleChannels.map((channel) => (
              <div key={channel.id} className="flex items-center gap-2.5 border-b border-[#f1e8dd] px-3 py-2.5 last:border-0">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#791e30] text-xl text-[#e2c17d]">
                  {channel.avatar_path ? (
                    <img src={channel.avatar_path} alt="" className="h-full w-full object-cover" />
                  ) : "📢"}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-bold text-[#302326]">{channel.title}</p>
                  <p className="truncate text-[13px] text-stone-500">
                    @{channel.username} · 👥 {channel.member_count} · {channel.visibility === "private" ? "🔒 သီးသန့်" : "အများသုံး"}
                  </p>
                  {channel.description && (
                    <p className="truncate text-xs text-stone-500">{channel.description}</p>
                  )}
                </div>
                <div className="flex shrink-0 flex-col gap-1.5">
                  {channel.is_joined && channel.member_status === "pending" && channel.owner_id !== userId ? (
                    <>
                      <span className="rounded-lg bg-[#fff6e8] px-3 py-1.5 text-center text-xs font-bold text-[#791e30]">⏳ အတည်ပြုရန် စောင့်နေသည်</span>
                      <button type="button" onClick={() => void leaveChannel(channel)} className="rounded-lg border px-3 py-1.5 text-xs">တောင်းဆိုမှု ဖျက်ရန်</button>
                    </>
                  ) : channel.is_joined ? (
                    <>
                      <Link href={`/community/channels/${channel.id}`} className="rounded-lg bg-[#791e30] px-3 py-1.5 text-center text-xs font-bold text-white">ဖွင့်ရန်</Link>
                      {channel.owner_id !== userId && (
                        <button type="button" onClick={() => void leaveChannel(channel)} className="rounded-lg border px-3 py-1.5 text-xs">ထွက်ရန်</button>
                      )}
                    </>
                  ) : channel.visibility === "public" ? (
                    <button type="button" onClick={() => void joinChannel(channel)} className="rounded-lg bg-[#e2c17d] px-3 py-1.5 text-xs font-bold text-[#4a1721]">စာရင်းသွင်းရန်</button>
                  ) : (
                    <span className="rounded-lg bg-stone-100 px-3 py-1.5 text-xs text-stone-500">သီးသန့်</span>
                  )}
                </div>
              </div>
            ))}
          </section>
        )}

        {showCreate && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <form
              onSubmit={createGroup}
              className="w-full max-w-md space-y-4 rounded-2xl bg-white p-5 shadow-xl"
            >
              <h2 className="text-lg font-bold text-[#791e30]">
                အုပ်စုအသစ် ဖန်တီးရန်
              </h2>

              <input
                required
                maxLength={80}
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="အုပ်စုအမည်"
                className="w-full rounded-xl border p-3 outline-none focus:border-[#b99558]"
              />

              <textarea
                maxLength={500}
                value={groupDescription}
                onChange={(e) => setGroupDescription(e.target.value)}
                placeholder="အုပ်စုအကြောင်းအရာ (မဖြည့်လည်းရသည်)"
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

      {menuRoom && (
        <div
          className="fixed inset-0 z-[65] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
          onClick={() => setMenuRoomId(null)}
        >
          <div
            role="menu"
            aria-label={roomTitle(menuRoom)}
            className="w-[260px] max-w-[calc(100vw-32px)] overflow-hidden rounded-2xl bg-[#2b2b2f] py-1.5 text-white shadow-2xl ring-1 ring-white/10"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="truncate px-4 pb-1.5 pt-2 text-xs font-semibold text-white/50">
              {roomTitle(menuRoom)}
            </p>
            <button
              type="button"
              role="menuitem"
              onClick={() => { setMenuRoomId(null); void togglePin(menuRoom.id, !!menuMember?.is_pinned); }}
              className="flex w-full items-center gap-3 px-4 py-3 text-left text-[15px] active:bg-white/10"
            >
              <span aria-hidden="true">📌</span>
              {menuMember?.is_pinned ? "ချိတ်ဖြုတ်ရန်" : "ချိတ်ရန်"}
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => { setMenuRoomId(null); void toggleArchive(menuRoom.id, !!menuMember?.is_archived); }}
              className="flex w-full items-center gap-3 px-4 py-3 text-left text-[15px] active:bg-white/10"
            >
              <span aria-hidden="true">📦</span>
              {menuMember?.is_archived ? "ပြန်ထုတ်ရန်" : "သိမ်းရန်"}
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => { setMenuRoomId(null); void toggleMute(menuRoom.id, !!menuMember?.is_muted); }}
              className="flex w-full items-center gap-3 px-4 py-3 text-left text-[15px] active:bg-white/10"
            >
              <span aria-hidden="true">{menuMember?.is_muted ? "🔔" : "🔕"}</span>
              {menuMember?.is_muted ? "အသံပြန်ဖွင့်ရန်" : "အသံပိတ်ရန်"}
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => { setMenuRoomId(null); setDeleteRoomId(menuRoom.id); }}
              className="flex w-full items-center gap-3 px-4 py-3 text-left text-[15px] font-semibold text-red-400 active:bg-white/10"
            >
              <span aria-hidden="true">🗑️</span>
              စကားပြောခန်း ဖျက်ရန်
            </button>
          </div>
        </div>
      )}

      {deleteRoomId && (() => {
        const target = rooms.find((r) => r.id === deleteRoomId);
        const targetMember = members.find((m) => m.room_id === deleteRoomId);
        const isOwner = targetMember?.role === "owner" || target?.created_by === userId;
        return (
          <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]" onClick={() => !deletingRoom && setDeleteRoomId(null)}>
            <div role="alertdialog" aria-label="စကားပြောခန်း ဖျက်ရန်" className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
              <h2 className="text-base font-bold text-red-700">🗑️ စကားပြောခန်း ဖျက်မလား?</h2>
              <p className="mt-2 text-sm leading-6 text-stone-600">
                ဖျက်ရင် ဒီစကားပြောခန်း သင့်စာရင်းက ပျောက်မယ်။ တစ်ဖက်လူရဲ့ စာရင်းမှာတော့ ကျန်နေနိုင်ပါတယ်။
                {target?.room_type === "group" && isOwner ? " သင်က အုပ်စုပိုင်ရှင် ဖြစ်နေပါတယ် — ဖျက်ရင် သင်ပဲ အုပ်စုက ထွက်သွားပြီး ကျန်အဖွဲ့ဝင်များ ဆက်ရှိနေပါမယ်။" : ""}
              </p>
              <div className="mt-4 flex gap-2">
                <button type="button" disabled={deletingRoom} onClick={() => setDeleteRoomId(null)} className="flex-1 rounded-xl border border-[#eadcc8] p-3 text-sm font-bold text-[#791e30] disabled:opacity-50">မလုပ်တော့ပါ</button>
                <button type="button" disabled={deletingRoom} onClick={() => void deleteChat(deleteRoomId)} className="flex-1 rounded-xl bg-red-600 p-3 text-sm font-bold text-white disabled:opacity-50">{deletingRoom ? "ဖျက်နေသည်..." : "ဖျက်မည်"}</button>
              </div>
            </div>
          </div>
        );
      })()}

      {qrOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-bold text-[#791e30]">QR ဖတ်ရန်</h2>
              <button
                type="button"
                onClick={() => setQrOpen(false)}
                className="rounded-lg border px-3 py-1 text-lg"
              >
                ×
              </button>
            </div>
            <div
              id="pyinsara-community-qr-reader"
              className="w-full overflow-hidden rounded-xl"
            />
            {qrError && (
              <p className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{qrError}</p>
            )}
            <label className={`mt-3 block cursor-pointer rounded-xl bg-[#791e30] p-3 text-center text-sm font-semibold text-white ${qrFileScanning ? "opacity-60" : ""}`}>
              {qrFileScanning ? "QR ပုံ ဖတ်နေသည်..." : "QR ပုံတင်ပြီး ဖတ်ရန်"}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                disabled={qrFileScanning}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  void scanQrImage(file);
                }}
              />
            </label>
            {qrError && (
              <button
                type="button"
                onClick={() => {
                  setQrError("");
                  setQrCameraAttempt((attempt) => attempt + 1);
                }}
                className="mt-2 w-full rounded-xl border border-[#791e30] p-3 text-sm font-semibold text-[#791e30]"
              >
                ကင်မရာ ပြန်ဖွင့်ရန်
              </button>
            )}
          </div>
        </div>
      )}

      {showMyQR && (
  <div
    className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4"
    onClick={() => setShowMyQR(false)}
  >
    <div
      className="w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-2xl"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between">
        <h2 className="font-bold text-[#791e30]">ကျွန်ုပ်၏ QR</h2>
        <button
          type="button"
          onClick={() => setShowMyQR(false)}
          className="rounded-full px-3 py-1 text-xl text-stone-500"
        >
          ×
        </button>
      </div>

      <div className="mx-auto mt-5 inline-block rounded-2xl border border-[#eadcc8] bg-white p-3">
        {userId && (
          <QRCodeSVG
            value={`pyinsara:user:${userId}`}
            size={230}
            level="H"
          />
        )}
      </div>

      <p className="mt-4 text-sm text-stone-500">Customer Code</p>
      <p className="mt-1 text-xl font-bold tracking-wider text-[#791e30]">
        {customerCode || "မရရှိသေးပါ"}
      </p>

      <Link
        href="/community/friends"
        className="mt-5 inline-block rounded-xl bg-[#791e30] px-5 py-3 text-sm font-bold text-white"
      >
        သူငယ်ချင်းများသို့
      </Link>
    </div>
  </div>
)}

{!showArchived && (
        <>
          {showCreateMenu && (
            <div className="fixed bottom-[160px] right-4 z-40 w-56 overflow-hidden rounded-2xl border border-[#e2c17d] bg-white shadow-2xl">
              <Link
                href="/community/new-chat"
                onClick={() => setShowCreateMenu(false)}
                className="flex items-center gap-3 border-b border-[#f1e8dd] px-4 py-3 font-semibold text-[#302326] active:bg-[#fffaf5]"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#f7f1e8] text-xl">💬</span>
                <span>
                  စကားပြောအသစ်
                  <span className="block text-xs font-normal text-stone-500">တစ်ဦးချင်း စကားပြောရန်</span>
                </span>
              </Link>

              <button
                type="button"
                onClick={() => {
                  setShowCreateMenu(false);
                  setShowCreate(true);
                }}
                className="flex w-full items-center gap-3 border-b border-[#f1e8dd] px-4 py-3 text-left font-semibold text-[#302326] active:bg-[#fffaf5]"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#f7f1e8] text-xl">👥</span>
                <span>အုပ်စုအသစ်</span>
              </button>

              <Link
                href="/community/channels/create"
                onClick={() => setShowCreateMenu(false)}
                className="flex items-center gap-3 px-4 py-3 font-semibold text-[#302326] active:bg-[#fffaf5]"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#f7f1e8] text-xl">📢</span>
                <span>ချန်နယ်အသစ်</span>
              </Link>
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowCreateMenu(!showCreateMenu)}
            className="fixed bottom-[96px] right-4 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-[#791e30] text-2xl font-light text-[#e2c17d] shadow-lg ring-2 ring-[#e2c17d]"
            aria-label="စကားပြော၊ အုပ်စု သို့မဟုတ် ချန်နယ် အသစ်ဖန်တီးရန်"
          >
            {showCreateMenu ? "×" : "+"}
          </button>
        </>
      )}
    </main>
  );
}
