"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import ChatMessageReactions from "@/components/chat/chat-message-reactions";


type ChatMessage = {
  id: string;
  room_id: string;
  sender_id: string;
  content: string | null;
  message_type: string;
  media_path: string | null;
  media_name: string | null;
  created_at: string;
  edited_at: string | null;
  deleted_at?: string | null;
  media_url?: string;
};

export default function ChatRoomPage() {
  const params = useParams();
  const router = useRouter();
  const roomId = params.roomId as string;

  const [userId, setUserId] = useState("");
  const [onlineUsers, setOnlineUsers] = useState<string[]>([]);
  const [otherLastSeen, setOtherLastSeen] = useState<string | null>(null);
  const [roomName, setRoomName] = useState("Chat");
const [isGroup, setIsGroup] = useState(false);
const [showGroupInfo, setShowGroupInfo] = useState(false);
const [groupMembers, setGroupMembers] = useState<any[]>([]);
const [groupInfoLoading, setGroupInfoLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [previewFile, setPreviewFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [previewText, setPreviewText] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  async function addMediaUrl(item: ChatMessage) {
    if (!item.media_path) return item;

    const { data } = await supabase.storage
      .from("chat-media")
      .createSignedUrl(item.media_path, 3600);

    return { ...item, media_url: data?.signedUrl || "" };
  }

  useEffect(() => {
    let active = true;

    async function loadRoom() {
      const { data: authData } = await supabase.auth.getUser();

      if (!authData.user) {
        router.replace("/login");
        return;
      }

      if (!active) return;
      setUserId(authData.user.id);

      const { data: room, error: roomError } = await supabase
        .from("chat_rooms")
        .select("id,name,room_type")
        .eq("id", roomId)
        .single();

      if (roomError) {
        if (active) {
          setError("Chat အခန်းဖတ်မရပါ။ " + roomError.message);
          setLoading(false);
        }
        return;
      }

      if (active) {
    setRoomName(room.name || "Private Chat");
    setIsGroup(room.room_type === "group");
  }

      const { data, error: messageError } = await supabase
        .from("chat_messages")
        .select("*")
        .eq("room_id", roomId)
        .is("deleted_at", null)
        .order("created_at", { ascending: true });

      if (!active) return;

      if (messageError) {
        setError(messageError.message);
      } else {
        const rows = await Promise.all(
          (data || []).map((item) => addMediaUrl(item as ChatMessage))
        );
        if (active) setMessages(rows);
      }

      if (active) setLoading(false);
    }

    loadRoom();

    const handleOnline = () => {
      setError("");
      loadRoom();
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible" && navigator.onLine) {
        loadRoom();
      }
    };

    window.addEventListener("online", handleOnline);
    document.addEventListener("visibilitychange", handleVisibility);

    const channel = supabase
      .channel(`chat-room-${roomId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "chat_messages",
          filter: `room_id=eq.${roomId}`,
        },
        async (payload) => {
          if (!active) return;

          if (payload.eventType === "INSERT") {
            const item = await addMediaUrl(payload.new as ChatMessage);
            if (!active) return;
            setMessages((current) =>
              current.some((row) => row.id === item.id)
                ? current
                : [...current, item]
            );
          }

          if (payload.eventType === "UPDATE") {
            const item = await addMediaUrl(payload.new as ChatMessage);
            if (!active) return;
            setMessages((current) =>
              current
                .map((row) => row.id === item.id ? item : row)
                .filter((row) => !row.deleted_at)
            );
          }

          if (payload.eventType === "DELETE") {
            const deleted = payload.old as ChatMessage;
            setMessages((current) =>
              current.filter((row) => row.id !== deleted.id)
            );
          }
        }
      )
      .subscribe();

    return () => {
      active = false;
      window.removeEventListener("online", handleOnline);
      document.removeEventListener("visibilitychange", handleVisibility);
      supabase.removeChannel(channel);
    };
  }, [roomId, router]);

  useEffect(() => {
    if (!userId || !roomId) return;

    let active = true;

    async function loadLastSeen() {
      const { data } = await supabase
        .from("chat_room_members")
        .select("user_id,last_seen_at")
        .eq("room_id", roomId)
        .neq("user_id", userId);

      if (active && data?.length) {
        setOtherLastSeen(data[0].last_seen_at);
      }
    }

    loadLastSeen();

    const presenceChannel = supabase
      .channel(`presence-${roomId}`, {
        config: { presence: { key: userId } },
      })
      .on("presence", { event: "sync" }, () => {
        if (!active) return;

        const state = presenceChannel.presenceState();
        const ids = Object.values(state)
          .flat()
          .map((item: any) => item.user_id)
          .filter((id: string) => id && id !== userId);

        setOnlineUsers([...new Set(ids)]);
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED" && active) {
          await supabase.rpc("set_chat_presence", {
            _is_online: true,
          });

          await presenceChannel.track({
            user_id: userId,
            online_at: new Date().toISOString(),
          });
        }
      });

    return () => {
      active = false;
      void presenceChannel.untrack();
      void supabase.rpc("set_chat_presence", {
        _is_online: false,
      });
      void supabase.removeChannel(presenceChannel);
    };
  }, [userId, roomId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function sendMessage(e: React.FormEvent) {
    e.preventDefault();
    const content = message.trim();

    if (!content || !userId || sending) return;

    setSending(true);
    setError("");

    const { error: sendError } = await supabase
      .from("chat_messages")
      .insert({
        room_id: roomId,
        sender_id: userId,
        content,
        message_type: "text",
      });

    if (sendError) {
      setError("စာပို့မရပါ။ " + sendError.message);
    } else {
      setMessage("");
    }

    setSending(false);
  }

  async function uploadMedia(file?: File) {
    if (!file || !userId || sending) return;

    const isImage = file.type.startsWith("image/");
    const isVideo = file.type.startsWith("video/");
    const allowedTypes = [
      "image/jpeg", "image/png", "image/webp", "image/gif",
      "video/mp4", "video/webm",
      "application/pdf",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.ms-excel",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "text/plain",
    ];

    if (!allowedTypes.includes(file.type)) {
      setError("ပံ့ပိုးထားသော Photo, Video, PDF, Word, Excel သို့မဟုတ် TXT ဖိုင်ကို ရွေးပါ။");
      return;
    }

    if (file.size > 50 * 1024 * 1024) {
      setError("ဖိုင်အရွယ်အစား 50MB ထက် မကျော်ရပါ။");
      return;
    }

    setSending(true);
    setError("");

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `${roomId}/${userId}/${Date.now()}-${safeName}`;

    const { error: uploadError } = await supabase.storage
      .from("chat-media")
      .upload(path, file, {
        contentType: file.type,
        upsert: false,
      });

    if (uploadError) {
      setError("ဖိုင်တင်မရပါ။ " + uploadError.message);
      setSending(false);
      return;
    }

    const { error: saveError } = await supabase
      .from("chat_messages")
      .insert({
        room_id: roomId,
        sender_id: userId,
        content: null,
        message_type: isImage ? "image" : isVideo ? "video" : "file",
        media_path: path,
        media_mime: file.type,
        media_name: file.name,
      });

    if (saveError) {
      await supabase.storage.from("chat-media").remove([path]);
      setError("ဖိုင်တင်ပြီး Message သိမ်းမရပါ။ " + saveError.message);
    }

    setSending(false);
    if (!saveError) {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewFile(null);
      setPreviewUrl("");
    }
    if (fileRef.current) fileRef.current.value = "";
  }

  async function downloadMedia(item: ChatMessage) {
    if (!item.media_path) return;

    const { data, error: downloadError } = await supabase.storage
      .from("chat-media")
      .download(item.media_path);

    if (downloadError || !data) {
      setError("Download မရပါ။ " + (downloadError?.message || ""));
      return;
    }

    const url = URL.createObjectURL(data);
    const link = document.createElement("a");
    link.href = url;
    link.download = item.media_name || "pyinsara-file";
    link.click();
    URL.revokeObjectURL(url);
  }

async function toggleGroupInfo() {
  const next = !showGroupInfo;
  setShowGroupInfo(next);
  if (!next || !isGroup) return;

  setGroupInfoLoading(true);
  const { data, error: membersError } = await supabase.rpc(
    "get_chat_group_members",
    { _room_id: roomId }
  );

  if (membersError) {
    setError("Group Member ဖတ်မရပါ။ " + membersError.message);
  } else {
    setGroupMembers(data || []);
  }
  setGroupInfoLoading(false);
}



  return (
    <main className="flex min-h-screen flex-col bg-[#F7F1E8] text-[#302326]">
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-[#B99558] bg-[#302326] px-4 py-4 text-white shadow-lg">
        <Link href="/chat" className="text-2xl text-[#E2C17D]">‹</Link>
        <div className="flex h-11 w-11 items-center justify-center rounded-full border border-[#B99558] bg-[#861D2B] text-xl">💬</div>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-bold text-[#E2C17D]">{roomName}</h1>
          <p className="text-[10px] text-[#D8C9C0]">
            {onlineUsers.length > 0
              ? "🟢 Online"
              : otherLastSeen
                ? `Offline · Last seen ${new Date(otherLastSeen).toLocaleString()}`
                : "Offline"}
          </p>
        </div>
        {isGroup && (
  <button type="button" title="Group Info" onClick={toggleGroupInfo}
    className="rounded-full border border-[#B99558] px-3 py-2 text-sm">
    👥
  </button>
)}
<button type="button" title="Voice Call" className="rounded-full border border-[#B99558] px-3 py-2" onClick={() => alert("Voice Call ကို နောက်အဆင့်မှာ တည်ဆောက်ပါမယ်။")}>☎</button>
        <button type="button" title="Video Call" className="rounded-full border border-[#B99558] px-3 py-2" onClick={() => alert("Video Call ကို နောက်အဆင့်မှာ တည်ဆောက်ပါမယ်။")}>▣</button>
      </header>

      {isGroup && showGroupInfo && (
  <div className="border-b border-[#B99558] bg-white px-4 py-4">
    <div className="mx-auto max-w-2xl">
      <div className="flex items-center justify-between">
        <h2 className="font-bold text-[#861D2B]">👥 Group Members</h2>
        <span className="text-xs text-[#927F70]">{groupMembers.length} ယောက်</span>
      </div>
      {groupInfoLoading ? (
        <p className="py-4 text-sm text-[#927F70]">ဖတ်နေသည်...</p>
      ) : (
        <div className="mt-3 space-y-2">
          {groupMembers.map((member) => (
            <div key={member.user_id}
              className="flex items-center justify-between rounded-xl border border-[#E2D5C5] px-3 py-2">
              <span className="text-sm font-semibold">
                {member.full_name || "Pyinsara User"}
              </span>
              <span className={`rounded-full px-3 py-1 text-xs font-bold ${
                member.role === "admin"
                  ? "bg-[#861D2B] text-white"
                  : "bg-[#F7F1E8] text-[#927F70]"
              }`}>
                {member.role === "admin" ? "Admin" : "Member"}
              </span>
            </div>
          ))}
          {groupMembers.length === 0 && (
            <p className="py-3 text-sm text-[#927F70]">Member မရှိသေးပါ။</p>
          )}
        </div>
      )}
    </div>
  </div>
)}
<section className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-3 py-4">
        {loading && <p className="py-10 text-center text-sm text-[#927F70]">Messages ဖတ်နေသည်...</p>}

        {!loading && messages.length === 0 && !error && (
          <div className="m-auto py-12 text-center">
            <div className="text-5xl">💬</div>
            <p className="mt-3 font-bold text-[#861D2B]">စကားစတင်ပြောကြရအောင်</p>
            <p className="mt-1 text-xs text-[#927F70]">ပထမဆုံး Message ကို ပို့လိုက်ပါ။</p>
          </div>
        )}

        <div className="space-y-3">
          {messages.map((item) => {
            const mine = item.sender_id === userId;

            return (
              <div key={item.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[88%] overflow-hidden rounded-2xl px-3 py-3 shadow-sm ${mine ? "rounded-br-sm bg-[#861D2B] text-white" : "rounded-bl-sm border border-[#E2D5C5] bg-white text-[#302326]"}`}>
                  {item.message_type === "image" && item.media_url && (
                    <a href={item.media_url} target="_blank" rel="noreferrer">
                      <img src={item.media_url} alt={item.media_name || "Chat photo"} className="max-h-80 w-full rounded-xl object-contain" />
                    </a>
                  )}

                  {item.message_type === "video" && item.media_url && (
                    <video src={item.media_url} controls playsInline preload="metadata" className="max-h-80 w-full rounded-xl bg-black" />
                  )}

                  {item.message_type === "file" && (
                    <div className="space-y-2">
                      <div className="flex min-w-[210px] items-center gap-3 rounded-xl bg-[#F7F1E8] p-3 text-[#302326]">
                        <span className="text-3xl">
                          {item.media_name?.toLowerCase().endsWith(".pdf") ? "📕" :
                           /\.(doc|docx)$/i.test(item.media_name || "") ? "📘" :
                           /\.(xls|xlsx)$/i.test(item.media_name || "") ? "📗" : "📄"}
                        </span>
                        <div className="min-w-0">
                          <p className="break-all text-sm font-bold">{item.media_name || "ဖိုင်"}</p>
                          <p className="text-[10px] text-[#927F70]">ဖိုင်တွဲ · Download လုပ်နိုင်သည်</p>
                        </div>
                      </div>
                      {item.media_name?.toLowerCase().endsWith(".pdf") && item.media_url && (
                        <>
                          <iframe
                            src={item.media_url}
                            title={item.media_name || "PDF"}
                            className="h-72 w-full rounded-xl bg-white"
                          />
                          <a
                            href={item.media_url}
                            target="_blank"
                            rel="noreferrer"
                            className="block text-center text-xs font-bold underline"
                          >
                            PDF ကို အပြည့်ဖွင့်ကြည့်ရန်
                          </a>
                        </>
                      )}
                    </div>
                  )}

                  {item.message_type === "text" && (
                    <p className="whitespace-pre-wrap break-words text-sm">{item.content || ""}</p>
                  )}

                  {item.media_path && (
                    <button type="button" onClick={() => downloadMedia(item)} className={`mt-2 block text-xs underline ${mine ? "text-[#F5D9D9]" : "text-[#861D2B]"}`}>
                      ↓ Download {item.media_name || "ဖိုင်"}
                    </button>
                  )}

                  <ChatMessageReactions messageId={item.id} />
                  <div className={`mt-2 text-right text-[10px] ${mine ? "text-[#E8C9C9]" : "text-[#927F70]"}`}>
                    {new Date(item.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    {item.edited_at ? " · ပြင်ဆင်ထားသည်" : ""}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {error && <p className="my-3 rounded-xl bg-white p-3 text-xs text-red-700">{error}</p>}
        <div ref={bottomRef} />
      </section>

      {previewFile && previewUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#B99558] bg-[#F7F1E8] shadow-2xl">
            <div className="flex items-center justify-between bg-[#302326] px-4 py-3">
              <h2 className="font-bold text-[#E2C17D]">မပို့ခင် Preview</h2>
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(previewUrl);
                  setPreviewUrl("");
                  setPreviewFile(null);
                  if (fileRef.current) fileRef.current.value = "";
                }}
                className="text-xl text-white"
              >
                ✕
              </button>
            </div>

            <div className="p-4">
              {previewFile.type.startsWith("image/") ? (
                <img
                  src={previewUrl}
                  alt="Photo Preview"
                  className="mx-auto max-h-[55vh] w-full rounded-xl object-contain"
                />
              ) : previewFile.type.startsWith("video/") ? (
                <video
                  src={previewUrl}
                  controls
                  playsInline
                  className="mx-auto max-h-[55vh] w-full rounded-xl bg-black"
                />
              ) : previewFile.type === "application/pdf" ? (
                <iframe
                  src={previewUrl}
                  title="PDF Preview"
                  className="h-[55vh] w-full rounded-xl bg-white"
                />
              ) : previewFile.type === "text/plain" ? (
                <pre className="max-h-[55vh] overflow-auto whitespace-pre-wrap break-words rounded-xl bg-white p-3 text-sm text-[#302326]">
                  {previewText || "စာသားဖိုင်ကို ဖတ်နေသည်..."}
                </pre>
              ) : (
                <div className="rounded-xl border border-[#E2D5C5] bg-white p-8 text-center">
                  <div className="text-6xl">
                    { /\.(doc|docx)$/i.test(previewFile.name) ? "📘" : "📗" }
                  </div>
                  <p className="mt-3 font-bold text-[#861D2B]">
                    { /\.(doc|docx)$/i.test(previewFile.name) ? "Word Document" : "Excel Spreadsheet" }
                  </p>
                  <p className="mt-2 text-xs text-[#927F70]">
                    ဖိုင်အမည်နှင့် အရွယ်အစားကို စစ်ဆေးပြီး ပို့နိုင်ပါပြီ။
                  </p>
                </div>
              )}

              <p className="mt-3 truncate text-sm font-semibold text-[#302326]">
                {previewFile.name}
              </p>
              <p className="mt-1 text-xs text-[#927F70]">
                {(previewFile.size / (1024 * 1024)).toFixed(2)} MB
              </p>

              <div className="mt-4 flex gap-3">
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => {
                    URL.revokeObjectURL(previewUrl);
                    setPreviewUrl("");
                    setPreviewFile(null);
                    if (fileRef.current) fileRef.current.value = "";
                  }}
                  className="flex-1 rounded-full border border-[#B99558] px-4 py-3 text-sm font-bold text-[#861D2B]"
                >
                  ပြန်ရွေးမယ်
                </button>
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => uploadMedia(previewFile)}
                  className="flex-1 rounded-full bg-[#861D2B] px-4 py-3 text-sm font-bold text-white disabled:opacity-50"
                >
                  {sending ? "ပို့နေသည်..." : "ပို့မယ်"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <form onSubmit={sendMessage} className="sticky bottom-0 border-t border-[#E2D5C5] bg-white p-3">
        <div className="mx-auto flex max-w-2xl items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/plain,.doc,.docx,.xls,.xlsx,.pdf,.txt"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;

              const validTypes = [
                "image/jpeg", "image/png", "image/webp", "image/gif",
                "video/mp4", "video/webm", "application/pdf",
                "application/msword",
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                "application/vnd.ms-excel",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                "text/plain",
              ];

              if (!validTypes.includes(file.type)) {
                setError("Photo, Video, PDF, Word, Excel သို့မဟုတ် TXT ဖိုင်ကိုသာ ရွေးပါ။");
                e.target.value = "";
                return;
              }

              if (file.size > 50 * 1024 * 1024) {
                setError("ဖိုင်အရွယ်အစား 50MB ထက် မကျော်ရပါ။");
                e.target.value = "";
                return;
              }

              setError("");
              if (previewUrl) URL.revokeObjectURL(previewUrl);
              setPreviewFile(file);
              setPreviewUrl(URL.createObjectURL(file));
              setPreviewText("");
              if (file.type === "text/plain") {
                file.text().then(setPreviewText).catch(() => setPreviewText("ဖိုင်ကို ဖတ်မရပါ။"));
              }
            }}
          />

          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={sending}
            title="Photo သို့မဟုတ် Video ပို့ရန်"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#B99558] text-xl text-[#861D2B] disabled:opacity-40"
          >
            ＋
          </button>

          <input
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="စာရေးရန်..."
            className="min-w-0 flex-1 rounded-full border border-[#D8C9C0] bg-[#F7F1E8] px-4 py-3 text-sm outline-none focus:border-[#861D2B]"
          />

          <button
            type="submit"
            disabled={!message.trim() || sending}
            className="rounded-full bg-[#861D2B] px-5 py-3 text-sm font-bold text-white disabled:opacity-40"
          >
            {sending ? "..." : "ပို့မယ်"}
          </button>
        </div>
        <p className="mx-auto mt-2 max-w-2xl text-center text-[10px] text-[#927F70]">
          Photo / Video / PDF / Word / Excel / TXT · 50MB အထိ
        </p>
      </form>
    </main>
  );
}
