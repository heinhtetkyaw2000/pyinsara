"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import * as tus from "tus-js-client";
import OwlReactionBar from "@/components/community/owl-reaction-bar";
import OwlLoader from "@/components/owl-loader";

type Channel = {
  id: string;
  title: string;
  username: string;
  description: string | null;
  avatar_path: string | null;
  visibility: string;
  owner_id: string;
};

type Post = {
  id: string;
  channel_id: string;
  author_id: string;
  content: string | null;
  media_path: string | null;
  media_name: string | null;
  media_mime: string | null;
  is_pinned: boolean;
  is_edited: boolean;
  is_deleted: boolean;
  created_at: string;
  media_url?: string | null;
};

export default function ChannelDetailPage() {
  const params = useParams();
  const router = useRouter();
  const channelId = String(params.id);

  const [channel, setChannel] = useState<Channel | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [userId, setUserId] = useState("");
  const [memberRole, setMemberRole] = useState("");
  const [content, setContent] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [uploadStatus, setUploadStatus] = useState("");
  const [uploadPercent, setUploadPercent] = useState(0);
  const [attachmentMenu, setAttachmentMenu] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const galleryRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLInputElement>(null);
  const documentRef = useRef<HTMLInputElement>(null);

  const isOwner = !!channel && channel.owner_id === userId;
  const canPost =
    isOwner || memberRole === "owner" || memberRole === "admin";

  const loadChannel = useCallback(async () => {
    setLoading(true);
    setError("");

    const { data: auth } = await supabase.auth.getUser();
    const currentUserId = auth.user?.id || "";
    setUserId(currentUserId);

    if (!currentUserId) {
      setError("Channel ကြည့်ရန် Login ဝင်ပါ။");
      setLoading(false);
      return;
    }

    const { data: channelData, error: channelError } = await supabase
      .from("py_community_channels")
      .select("id,title,username,description,avatar_path,visibility,owner_id")
      .eq("id", channelId)
      .eq("is_active", true)
      .maybeSingle();

    if (channelError || !channelData) {
      setError(channelError?.message || "Channel ကို ရှာမတွေ့ပါ။");
      setChannel(null);
      setLoading(false);
      return;
    }

    const currentChannel = channelData as Channel;
    setChannel(currentChannel);

    const { data: membership } = await supabase
      .from("py_community_channel_members")
      .select("role")
      .eq("channel_id", channelId)
      .eq("user_id", currentUserId)
      .maybeSingle();

    setMemberRole(membership?.role || "");

    const { data: postData, error: postError } = await supabase
      .from("py_community_channel_posts")
      .select("*")
      .eq("channel_id", channelId)
      .eq("is_deleted", false)
      .order("is_pinned", { ascending: false })
      .order("created_at", { ascending: false });

    if (postError) {
      setError(postError.message);
      setPosts([]);
      setLoading(false);
      return;
    }

    const rows = (postData || []) as Post[];

    const postsWithMedia = await Promise.all(
      rows.map(async (post) => {
        if (!post.media_path) return { ...post, media_url: null };

        const { data } = await supabase.storage
          .from("py-community-media")
          .createSignedUrl(post.media_path, 3600);

        return { ...post, media_url: data?.signedUrl || null };
      })
    );

    setPosts(postsWithMedia);
    setLoading(false);
  }, [channelId]);

  useEffect(() => {
    const refreshFromRealtime = () => { void loadChannel(); };
    window.addEventListener("pyinsara:data-changed", refreshFromRealtime);
    return () => window.removeEventListener("pyinsara:data-changed", refreshFromRealtime);
  }, [loadChannel]);

  useEffect(() => {
    void loadChannel();
  }, [loadChannel]);

  async function subscribe() {
    if (!userId || busy || !channel) return;

    setBusy(true);
    setError("");

    const { error: joinError } = await supabase
      .from("py_community_channel_members")
      .insert({
        channel_id: channel.id,
        user_id: userId,
        role: "subscriber",
      });

    if (joinError) {
      setError(joinError.message);
    } else {
      await loadChannel();
    }

    setBusy(false);
  }

  async function unsubscribe() {
    if (!userId || busy || !channel || isOwner) return;

    setBusy(true);
    setError("");

    const { error: leaveError } = await supabase
      .from("py_community_channel_members")
      .delete()
      .eq("channel_id", channel.id)
      .eq("user_id", userId);

    if (leaveError) {
      setError(leaveError.message);
    } else {
      router.replace("/community/channels");
    }

    setBusy(false);
  }

  function clearSelectedFile() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl("");
    setSelectedFile(null);
    setUploadPercent(0);
  }

  function chooseFile(file: File | null) {
    setAttachmentMenu(false);
    if (!file) return;

    if (file.size > 50 * 1024 * 1024) {
      setError("ဖိုင်အရွယ်အစား 50MB ထက် မကျော်ရပါ။");
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setError("");
    setSelectedFile(file);
    setUploadPercent(0);
    setPreviewUrl(URL.createObjectURL(file));
  }

  async function shareLocation() {
    setAttachmentMenu(false);

    if (!navigator.geolocation) {
      setError("ဒီဖုန်း Browser မှာ Location အသုံးမပြုနိုင်ပါ။");
      return;
    }

    setError("");
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        setContent(
          `[[py-location]]${JSON.stringify({ latitude, longitude })}`
        );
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
    setAttachmentMenu(false);
    const term = window.prompt("မျှဝေမည့်သူ၏ အမည် သို့မဟုတ် Username ကို ရှာပါ။");
    if (!term?.trim()) return;

    const query = term.trim();
    const [{ data: byUsername }, { data: byName }] = await Promise.all([
      supabase.from("profiles").select("id,full_name,username")
        .ilike("username", `%${query}%`).limit(10),
      supabase.from("profiles").select("id,full_name,username")
        .ilike("full_name", `%${query}%`).limit(10),
    ]);

    const matches = Array.from(
      new Map([...(byUsername || []), ...(byName || [])]
        .map((profile) => [profile.id, profile])).values()
    ).filter((profile) => profile.id !== userId);

    if (!matches.length) {
      setError("ရှာဖွေထားသော Contact ကို မတွေ့ပါ။");
      return;
    }

    const choices = matches.map((profile, index) =>
      `${index + 1}. ${profile.full_name || profile.username || "အမည်မရှိ"}${profile.username ? ` (@${profile.username})` : ""}`
    ).join("\n");

    const answer = window.prompt(`မျှဝေမည့် Contact နံပါတ်ကို ရွေးပါ။\n${choices}`);
    if (!answer) return;

    const index = Number(answer) - 1;
    if (!Number.isInteger(index) || index < 0 || index >= matches.length) {
      setError("Contact နံပါတ် မှားယွင်းနေပါတယ်။");
      return;
    }

    const profile = matches[index];
    setContent(
      `[[py-contact]]${JSON.stringify({
        full_name: profile.full_name || "",
        username: profile.username || "",
      })}`
    );
  }

  async function shareArticle() {
    setAttachmentMenu(false);
    const rawUrl = window.prompt("မျှဝေမည့် Article / Website URL ထည့်ပါ။");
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
    setContent(
      `[[py-article]]${JSON.stringify({
        url: url.toString(),
        title: title.trim() || url.hostname,
      })}`
    );
  }

  async function sendPost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!channel || !canPost || sending) return;

    const message = content.trim();

    if (!message && !selectedFile) {
      setError("စာသား သို့မဟုတ် ဖိုင်တစ်ခု ထည့်ပါ။");
      return;
    }

    setSending(true);
    setError("");
    setUploadStatus(selectedFile ? "ဖိုင် Upload လုပ်ရန် ပြင်ဆင်နေသည်..." : "Post တင်နေသည်...");

    let mediaPath: string | null = null;
    let mediaName: string | null = null;
    let mediaMime: string | null = null;

    if (selectedFile) {
      const safeName = selectedFile.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      mediaPath = `${channel.id}/${userId}/${Date.now()}-${safeName}`;
      mediaName = selectedFile.name;
      mediaMime = selectedFile.type || "application/octet-stream";

      setUploadPercent(0);
      setUploadStatus("ဖိုင် Upload လုပ်နေသည်...");

      try {
        const { data: sessionData, error: sessionError } =
          await supabase.auth.getSession();

        if (sessionError || !sessionData.session?.access_token) {
          throw new Error("Login Session မရှိပါ။ ပြန်ဝင်ပေးပါ။");
        }

        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const supabaseKey =
          process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
          process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

        if (!supabaseUrl || !supabaseKey) {
          throw new Error("Supabase Environment Variables မရှိပါ။");
        }

        await new Promise<void>((resolve, reject) => {
          const upload = new tus.Upload(selectedFile, {
            endpoint: `${supabaseUrl}/storage/v1/upload/resumable`,
            headers: {
              authorization: `Bearer ${sessionData.session!.access_token}`,
              apikey: supabaseKey,
              "x-upsert": "false",
            },
            metadata: {
              bucketName: "py-community-media",
              objectName: mediaPath!,
              contentType: mediaMime!,
              cacheControl: "3600",
            },
            chunkSize: 6 * 1024 * 1024,
            retryDelays: [0, 3000, 5000, 10000, 20000],
            removeFingerprintOnSuccess: true,
            onError(error) {
              reject(error);
            },
            onProgress(bytesUploaded, bytesTotal) {
              const percent = bytesTotal > 0
                ? Math.min(100, Math.round((bytesUploaded / bytesTotal) * 100))
                : 0;
              setUploadPercent(percent);
              setUploadStatus(`ဖိုင် Upload လုပ်နေသည်... ${percent}%`);
            },
            onSuccess() {
              setUploadPercent(100);
              resolve();
            },
          });

          upload.start();
        });
      } catch (uploadError) {
        setUploadStatus("");
        setUploadPercent(0);
        setError(
          `ဖိုင် Upload မအောင်မြင်ပါ။ ${
            uploadError instanceof Error ? uploadError.message : String(uploadError)
          }`
        );
        setSending(false);
        return;
      }
    }

    setUploadStatus("Channel Post သိမ်းဆည်းနေသည်...");
    const { error: insertError } = await supabase
      .from("py_community_channel_posts")
      .insert({
        channel_id: channel.id,
        author_id: userId,
        content: message || null,
        media_path: mediaPath,
        media_name: mediaName,
        media_mime: mediaMime,
      });

    if (insertError) {
      if (mediaPath) {
        await supabase.storage.from("py-community-media").remove([mediaPath]);
      }
      setError(`Post တင်မရပါ။ ${insertError.message}`);
      setUploadStatus("");
      setSending(false);
      return;
    }

    setContent("");
    clearSelectedFile();
    setUploadStatus("");
    setSending(false);
    await loadChannel();
  }

  async function deletePost(post: Post) {
    if (!channel || busy) return;

    const confirmed = window.confirm("ဒီ Post ကို ဖျက်မှာ သေချာပါသလား?");
    if (!confirmed) return;

    setBusy(true);
    setError("");

    const { error: deleteError } = await supabase
      .from("py_community_channel_posts")
      .delete()
      .eq("id", post.id);

    if (deleteError) {
      setError(deleteError.message);
    } else {
      if (post.media_path) {
        await supabase.storage
          .from("py-community-media")
          .remove([post.media_path]);
      }
      await loadChannel();
    }

    setBusy(false);
  }

  function renderPostContent(post: Post) {
    const value = post.content || "";

    if (value.startsWith("[[py-location]]")) {
      try {
        const location = JSON.parse(value.slice("[[py-location]]".length));
        const url = `https://www.google.com/maps?q=${location.latitude},${location.longitude}`;
        return (
          <a href={url} target="_blank" rel="noreferrer"
            className="block rounded-xl border border-[#eadcc5] bg-[#fffaf5] p-3 text-sm font-bold text-[#791e30]">
            📍 တည်နေရာကို ကြည့်ရန်
            <span className="mt-1 block text-xs font-normal text-[#927f70]">Google Maps ဖြင့် ဖွင့်ပါ</span>
          </a>
        );
      } catch { return null; }
    }

    if (value.startsWith("[[py-contact]]")) {
      try {
        const contact = JSON.parse(value.slice("[[py-contact]]".length));
        return (
          <div className="rounded-xl border border-[#eadcc5] bg-[#fffaf5] p-3 text-sm text-[#791e30]">
            <p className="font-bold">👤 Contact မျှဝေထားသည်</p>
            <p className="mt-1 font-semibold">{contact.full_name || "အမည်မရှိ"}</p>
            {contact.username && <p className="text-xs text-[#927f70]">@{contact.username}</p>}
          </div>
        );
      } catch { return null; }
    }

    if (value.startsWith("[[py-article]]")) {
      try {
        const article = JSON.parse(value.slice("[[py-article]]".length));
        return (
          <a href={article.url} target="_blank" rel="noreferrer"
            className="block rounded-xl border border-[#eadcc5] bg-[#fffaf5] p-3 text-sm text-[#791e30]">
            <p className="font-bold">📰 {article.title || "Article ဖွင့်ရန်"}</p>
            <p className="mt-1 break-all text-xs text-[#927f70]">{article.url}</p>
            <p className="mt-2 text-xs font-bold">ဖတ်ရှုရန် ↗</p>
          </a>
        );
      } catch { return null; }
    }

    return (
      <p className="whitespace-pre-wrap break-words text-sm leading-6 text-[#302326]">
        {value}
      </p>
    );
  }

  function renderMedia(post: Post) {
    if (!post.media_url) {
      return (
        <p className="mt-2 text-xs text-[#927f70]">
          ပူးတွဲဖိုင်ကို ဖွင့်မရပါ။ Storage Policy ကို စစ်ဆေးပါ။
        </p>
      );
    }

    const mime = post.media_mime || "";

    if (mime.startsWith("image/")) {
      return (
        <a href={post.media_url} target="_blank" rel="noreferrer">
          <img
            src={post.media_url}
            alt={post.media_name || "Channel image"}
            className="mt-3 max-h-[420px] w-full rounded-xl bg-[#f5eadb] object-contain"
          />
        </a>
      );
    }

    if (mime.startsWith("video/")) {
      return (
        <video
          controls
          playsInline
          preload="metadata"
          src={post.media_url}
          className="mt-3 max-h-[420px] w-full rounded-xl bg-black"
        />
      );
    }

    if (mime.startsWith("audio/")) {
      return (
        <audio controls src={post.media_url} className="mt-3 w-full" />
      );
    }

    return (
      <a
        href={post.media_url}
        target="_blank"
        rel="noreferrer"
        className="mt-3 flex items-center gap-3 rounded-xl border border-[#eadcc5] bg-[#fffaf5] p-3 text-sm font-bold text-[#791e30]"
      >
        <span className="text-2xl">📄</span>
        <span className="min-w-0 flex-1 truncate">
          {post.media_name || "ဖိုင်ဖွင့်ရန်"}
        </span>
        <span>↗</span>
      </a>
    );
  }

  const joined = isOwner || !!memberRole;

  return (
    <main className="min-h-screen bg-[#fffaf5] pb-8 text-[#302326]">
      <header className="sticky top-0 z-20 border-b border-[#eadcc5] bg-[#fffaf5]/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center gap-3">
          <Link
            href="/community/channels"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#eadcc5] bg-white text-xl"
          >
            ←
          </Link>

          <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-[#f5eadb] text-2xl">
            {channel?.avatar_path ? (
              <img
                src={channel.avatar_path}
                alt=""
                className="h-full w-full object-cover"
              />
            ) : (
              "📢"
            )}
          </div>

          <div className="min-w-0 flex-1">
            <h1 className="truncate font-black text-[#791e30]">
              {channel?.title || "Channel"}
            </h1>
            <p className="truncate text-xs text-[#b99558]">
              {channel ? `@${channel.username}` : "Community Channel"}
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadChannel()}
            className="rounded-xl border border-[#eadcc5] bg-white px-3 py-2 text-sm"
          >
            ↻
          </button>
        </div>
      </header>

      <section className="mx-auto max-w-2xl space-y-4 px-4 py-4">
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <OwlLoader className="!min-h-[180px]" />
        ) : !channel ? (
          <div className="rounded-2xl bg-white p-6 text-center text-sm text-[#927f70]">
            Channel ကို ဖွင့်မရပါ။
            <Link
              href="/community/channels"
              className="mt-3 block font-bold text-[#791e30]"
            >
              Channel စာရင်းသို့ ပြန်သွားရန်
            </Link>
          </div>
        ) : (
          <>
            <div className="rounded-2xl border border-[#eadcc5] bg-white p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-lg font-black text-[#791e30]">
                    {channel.title}
                  </h2>
                  <p className="mt-1 text-xs text-[#b99558]">
                    @{channel.username} · {channel.visibility}
                  </p>
                </div>
                <span className="text-3xl">📢</span>
              </div>

              {channel.description && (
                <p className="mt-3 whitespace-pre-wrap text-sm text-[#6e5b50]">
                  {channel.description}
                </p>
              )}

              {!joined && channel.visibility === "public" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void subscribe()}
                  className="mt-4 w-full rounded-xl bg-[#791e30] py-3 text-sm font-bold text-[#f1d493] disabled:opacity-50"
                >
                  {busy ? "လုပ်ဆောင်နေသည်..." : "＋ Subscribe"}
                </button>
              )}

              {joined && !isOwner && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void unsubscribe()}
                  className="mt-4 rounded-xl border border-[#eadcc5] px-4 py-2 text-xs font-bold text-[#927f70] disabled:opacity-50"
                >
                  {busy ? "..." : "Leave Channel"}
                </button>
              )}

              {isOwner && (
                <p className="mt-3 text-xs font-bold text-[#b99558]">
                  Channel Owner
                </p>
              )}
            </div>

            {canPost && (
              <form
                onSubmit={sendPost}
                className="rounded-2xl border border-[#eadcc5] bg-white p-3"
              >
                <textarea
                  rows={3}
                  maxLength={10000}
                  value={content}
                  onChange={(event) => setContent(event.target.value)}
                  placeholder="Channel မှာ Post တင်ပါ..."
                  className="w-full resize-none rounded-xl bg-[#fffaf5] p-3 text-sm outline-none focus:ring-1 focus:ring-[#b99558]"
                />

                <input
                  ref={galleryRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(event) => {
                    chooseFile(event.target.files?.[0] || null);
                    event.currentTarget.value = "";
                  }}
                />

                <input
                  ref={videoRef}
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={(event) => {
                    chooseFile(event.target.files?.[0] || null);
                    event.currentTarget.value = "";
                  }}
                />

                <input
                  ref={documentRef}
                  type="file"
                  accept="application/pdf,audio/*"
                  className="hidden"
                  onChange={(event) => {
                    chooseFile(event.target.files?.[0] || null);
                    event.currentTarget.value = "";
                  }}
                />

                {selectedFile && (
                  <div className="mt-3 overflow-hidden rounded-xl border border-[#eadcc5] bg-[#fffaf5]">
                    <div className="flex items-center justify-between gap-2 bg-[#f5eadb] p-3">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-[#791e30]">
                          📎 {selectedFile.name}
                        </p>
                        <p className="mt-1 text-[11px] text-[#927f70]">
                          {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={sending}
                        onClick={clearSelectedFile}
                        className="shrink-0 rounded-lg px-3 py-2 text-sm font-bold text-red-700 disabled:opacity-40"
                      >
                        ✕ ဖယ်ရန်
                      </button>
                    </div>

                    {selectedFile.type.startsWith("image/") ? (
                      <img
                        src={previewUrl}
                        alt="Upload preview"
                        className="max-h-[320px] w-full bg-white object-contain"
                      />
                    ) : selectedFile.type.startsWith("video/") ? (
                      <video
                        src={previewUrl}
                        controls
                        playsInline
                        className="max-h-[320px] w-full bg-black"
                      />
                    ) : selectedFile.type.startsWith("audio/") ? (
                      <div className="p-3">
                        <p className="mb-2 text-xs font-bold text-[#791e30]">အသံဖိုင် Preview</p>
                        <audio src={previewUrl} controls className="w-full" />
                      </div>
                    ) : selectedFile.type === "application/pdf" ? (
                      <iframe
                        src={previewUrl}
                        title="PDF Preview"
                        className="h-64 w-full bg-white"
                      />
                    ) : (
                      <div className="p-5 text-center text-3xl">📄</div>
                    )}
                  </div>
                )}

                {uploadStatus && (
        <div className="mt-3 rounded-xl border border-[#eadcc5] bg-[#fffaf5] p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-[#791e30]">{uploadStatus}</p>
            {selectedFile && (
              <span className="shrink-0 text-sm font-black tabular-nums text-[#791e30]">
                {uploadPercent}%
              </span>
            )}
          </div>

          <div className="mt-3 flex items-center justify-center gap-2">
            {["love", "funny", "wow", "sad", "angry", "thanks"].map((owl) => (
              <img
                key={owl}
                src={`/owls/${owl}.webp`}
                alt=""
                className="h-7 w-7 animate-pulse object-contain"
              />
            ))}
          </div>

          <div
            className="mt-3 h-2.5 overflow-hidden rounded-full bg-[#eadcc5]"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={uploadPercent}
          >
            <div
              className="h-full rounded-full bg-[#b99558] transition-[width] duration-200 ease-out"
              style={{ width: `${uploadPercent}%` }}
            />
          </div>
        </div>
      )}

                {attachmentMenu && (
                  <div className="mt-2 grid grid-cols-2 gap-2 rounded-xl border border-[#eadcc5] bg-[#fffaf5] p-2">
                    <button type="button" onClick={() => galleryRef.current?.click()}
                      className="rounded-xl bg-white p-3 text-sm font-bold text-[#791e30]">
                      🖼️ Gallery
                    </button>
                    <button type="button" onClick={() => videoRef.current?.click()}
                      className="rounded-xl bg-white p-3 text-sm font-bold text-[#791e30]">
                      🎬 Video
                    </button>
                    <button type="button" onClick={() => documentRef.current?.click()}
                      className="rounded-xl bg-white p-3 text-sm font-bold text-[#791e30]">
                      📎 File
                    </button>
                    <button type="button" onClick={() => void shareLocation()}
                      className="rounded-xl bg-white p-3 text-sm font-bold text-[#791e30]">
                      📍 Location
                    </button>
                    <button type="button" onClick={() => void shareContact()}
                      className="rounded-xl bg-white p-3 text-sm font-bold text-[#791e30]">
                      👤 Contact
                    </button>
                    <button type="button" onClick={() => void shareArticle()}
                      className="rounded-xl bg-white p-3 text-sm font-bold text-[#791e30]">
                      📰 Article
                    </button>
                  </div>
                )}

                <div className="mt-3 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setAttachmentMenu((value) => !value)}
                    className="rounded-xl border border-[#eadcc5] px-4 py-2 text-sm font-bold text-[#791e30]"
                  >
                    ＋ Attach
                  </button>

                  <button
                    type="submit"
                    disabled={sending}
                    className="rounded-xl bg-[#791e30] px-5 py-2.5 text-sm font-bold text-[#f1d493] disabled:opacity-50"
                  >
                    {sending ? (uploadStatus || "တင်နေသည်...") : "Post တင်မည်"}
                  </button>
                </div>
              </form>
            )}

            <div className="flex items-center justify-between">
              <h2 className="font-black text-[#791e30]">Channel Posts</h2>
              <span className="text-xs text-[#927f70]">
                {posts.length} Posts
              </span>
            </div>

            {posts.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#d9c6a6] bg-white p-8 text-center">
                <div className="text-4xl">📝</div>
                <p className="mt-2 text-sm font-bold text-[#791e30]">
                  Post မရှိသေးပါ
                </p>
                <p className="mt-1 text-xs text-[#927f70]">
                  ပထမဆုံး Post ကို ဒီနေရာမှာ တင်နိုင်ပါတယ်။
                </p>
              </div>
            ) : (
              posts.map((post) => (
                <article
                  key={post.id}
                  className="rounded-2xl border border-[#eadcc5] bg-white p-4 shadow-sm"
                >
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div className="text-xs font-bold text-[#b99558]">
                      {post.is_pinned ? "📌 Pinned · " : ""}
                      {new Date(post.created_at).toLocaleString()}
                      {post.is_edited ? " · Edited" : ""}
                    </div>

                    {(post.author_id === userId || isOwner) && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void deletePost(post)}
                        className="rounded-lg px-2 py-1 text-xs text-red-600 disabled:opacity-50"
                      >
                        ဖျက်ရန်
                      </button>
                    )}
                  </div>

                  {post.content && !post.media_path && renderPostContent(post)}

                  {renderMedia(post)}

                  {userId && (
                    <OwlReactionBar
                      targetId={post.id}
                      targetType="channel"
                      userId={userId}
                    />
                  )}
                </article>
              ))
            )}
          </>
        )}
      </section>
    </main>
  );
}
