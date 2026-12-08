"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import PostReactions from "@/components/channels/post-reactions";

type Channel = {
  id: string;
  title: string;
  username: string;
  description: string | null;
  owner_id: string;
  avatar_path?: string | null;
};

type Post = {
  id: string;
  channel_id: string;
  author_id: string;
  post_type: string;
  content: string | null;
  media_path: string | null;
  media_mime: string | null;
  media_name: string | null;
  created_at: string;
  is_pinned: boolean;
  views_count: number;
};

export default function ChannelDetailPage() {
  const params = useParams();
  const id = String(params.id);

  const [channel, setChannel] = useState<Channel | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [userId, setUserId] = useState("");
  const [role, setRole] = useState("");
  const [mediaUrls, setMediaUrls] = useState<Record<string, string>>({});
  const [mediaErrors, setMediaErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [content, setContent] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [subscriberCount, setSubscriberCount] = useState(0);
  const [membershipBusy, setMembershipBusy] = useState(false);

  const isAdmin = role === "owner" || role === "admin";
  const recordedViews = useRef(new Set<string>());
  const isAdminRef = useRef(false);

  useEffect(() => {
    isAdminRef.current = isAdmin;
  }, [isAdmin]);

  useEffect(() => {
    if (!file) {
      setPreviewUrl("");
      return;
    }

    const url = URL.createObjectURL(file);
    setPreviewUrl(url);

    return () => URL.revokeObjectURL(url);
  }, [file]);

  const load = useCallback(async () => {
    const { data: authData } = await supabase.auth.getUser();
    const user = authData.user;
    setUserId(user?.id || "");

    const { data: channelData, error: channelError } = await supabase
      .from("channels")
      .select("id,title,username,description,owner_id,avatar_path")
      .eq("id", id)
      .maybeSingle();

    if (channelError) {
      console.error("Channel load error:", channelError.message);
    }

    setChannel(channelData);

    let memberRole = "";
    if (user && channelData) {
      const { data: member } = await supabase
        .from("channel_members")
        .select("role")
        .eq("channel_id", id)
        .eq("user_id", user.id)
        .maybeSingle();

      memberRole = channelData.owner_id === user.id
        ? "owner"
        : member?.role || "";
    }

    setRole(memberRole);
    setIsSubscribed(memberRole === "subscriber");

    const { count } = await supabase
      .from("channel_members")
      .select("channel_id", { count: "exact", head: true })
      .eq("channel_id", id)
      .eq("role", "subscriber");

    setSubscriberCount(count || 0);

    const { data: postData, error: postError } = await supabase
      .from("channel_posts")
      .select("*")
      .eq("channel_id", id)
      .order("created_at", { ascending: false });

    if (postError) {
      console.error("Channel posts load error:", postError.message);
    }

    const list = (postData || []) as Post[];
    setPosts(list);

    setMediaUrls({});
    setMediaErrors({});

    const mediaResults = await Promise.all(
      list.map(async (post) => {
        if (!post.media_path) return null;

        const { data, error } = await supabase.storage
          .from("channel-media")
          .createSignedUrl(post.media_path, 3600);

        if (error) {
          console.error("Channel media signed URL error:", {
            postId: post.id,
            path: post.media_path,
            message: error.message,
          });
          return { id: post.id, error: error.message };
        }

        if (!data?.signedUrl) {
          return { id: post.id, error: "Signed URL မရရှိပါ။" };
        }

        return { id: post.id, url: data.signedUrl };
      })
    );

    const urls: Record<string, string> = {};
    const errors: Record<string, string> = {};
    for (const result of mediaResults) {
      if (!result || typeof result.id !== "string") continue;
      if ("url" in result && typeof result.url === "string") {
        urls[result.id] = result.url;
      } else if ("error" in result && typeof result.error === "string") {
        errors[result.id] = result.error;
      }
    }

    setMediaUrls(urls);
    setMediaErrors(errors);
    setLoading(false);
  }, [id]);

  useEffect(() => {
    load();

    const sub = supabase
      .channel(`channel-posts-${id}`)
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "channel_posts",
        filter: `channel_id=eq.${id}`,
      }, () => {
        load();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(sub);
    };
  }, [id, load]);

  useEffect(() => {
    if (!userId || posts.length === 0) return;

    let active = true;

    async function recordViews() {
      for (const post of posts) {
        const key = `${userId}:${post.id}`;
        if (recordedViews.current.has(key)) continue;
        recordedViews.current.add(key);

        const { data, error } = await supabase.rpc(
          "record_channel_post_view",
          { _post_id: post.id }
        );

        if (!error && active && data !== null) {
          setPosts((current) =>
            current.map((item) =>
              item.id === post.id
                ? { ...item, views_count: Number(data) }
                : item
            )
          );
        }
      }
    }

    recordViews();

    return () => {
      active = false;
    };
  }, [userId, posts]);

  async function toggleSubscription() {
    if (!userId) {
      window.location.href = "/login";
      return;
    }

    if (isAdmin || membershipBusy) return;

    setMembershipBusy(true);

    const result = isSubscribed
      ? await supabase.from("channel_members")
          .delete()
          .eq("channel_id", id)
          .eq("user_id", userId)
          .eq("role", "subscriber")
      : await supabase.from("channel_members")
          .insert({
            channel_id: id,
            user_id: userId,
            role: "subscriber",
          });

    if (result.error) {
      alert(result.error.message);
    } else {
      await load();
    }

    setMembershipBusy(false);
  }

  async function publish() {
    if (!isAdmin || (!content.trim() && !file) || busy) return;

    setBusy(true);

    let mediaPath: string | null = null;
    let postType = "text";

    try {
      if (file) {
        const isImage = file.type.startsWith("image/");
        const isVideo = file.type.startsWith("video/");
        const isPdf =
          file.type === "application/pdf" ||
          file.name.toLowerCase().endsWith(".pdf");

        if (!isImage && !isVideo && !isPdf) {
          alert("ပုံ၊ ဗီဒီယို သို့မဟုတ် PDF ဖိုင်သာ တင်နိုင်ပါတယ်။");
          return;
        }

        if (isPdf && file.type !== "application/pdf") {
          alert("PDF ဖိုင်အမျိုးအစား မမှန်ပါ။");
          return;
        }

        postType = isImage ? "image" : isVideo ? "video" : "file";

        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        mediaPath = `${id}/${crypto.randomUUID()}-${safeName}`;

        const { error: uploadError } = await supabase.storage
          .from("channel-media")
          .upload(mediaPath, file, {
            cacheControl: "3600",
            contentType: file.type,
            upsert: false,
          });

        if (uploadError) {
          alert(`ဖိုင် Upload မအောင်မြင်ပါ။ ${uploadError.message}`);
          mediaPath = null;
          return;
        }
      }

      const { error: insertError } = await supabase
        .from("channel_posts")
        .insert({
          channel_id: id,
          author_id: userId,
          post_type: postType,
          content: content.trim() || null,
          media_path: mediaPath,
          media_mime: file?.type || null,
          media_name: file?.name || null,
        });

      if (insertError) {
        if (mediaPath) {
          await supabase.storage.from("channel-media").remove([mediaPath]);
        }

        alert(`Post တင်မရပါ။ ${insertError.message}`);
        return;
      }

      setContent("");
      setFile(null);
      await load();
    } catch (error) {
      console.error("Publish error:", error);
      alert("Post တင်ရာတွင် အမှားတစ်ခု ဖြစ်ပွားခဲ့ပါတယ်။");
    } finally {
      setBusy(false);
    }
  }

  async function togglePin(post: Post) {
    if (!isAdmin) return;

    const { error } = await supabase
      .from("channel_posts")
      .update({
        is_pinned: !post.is_pinned,
        pinned_at: !post.is_pinned ? new Date().toISOString() : null,
      })
      .eq("id", post.id)
      .eq("channel_id", id);

    if (error) alert(error.message);
    else await load();
  }

  async function deletePost(post: Post) {
    if (!isAdmin || !window.confirm("ဒီ Post ကို ဖျက်မှာ သေချာပါသလား။")) {
      return;
    }

    const { error } = await supabase
      .from("channel_posts")
      .delete()
      .eq("id", post.id)
      .eq("channel_id", id);

    if (error) {
      alert(error.message);
      return;
    }

    if (post.media_path) {
      const { error: storageError } = await supabase.storage
        .from("channel-media")
        .remove([post.media_path]);

      if (storageError) {
        console.error("Media delete error:", storageError.message);
      }
    }

    await load();
  }

  async function editPost(post: Post) {
    if (!isAdmin) return;

    const next = window.prompt("Post စာသားပြင်ရန်", post.content || "");
    if (next === null) return;

    const { error } = await supabase
      .from("channel_posts")
      .update({ content: next.trim() || null })
      .eq("id", post.id)
      .eq("channel_id", id);

    if (error) alert(error.message);
    else await load();
  }

  function clearSelectedFile() {
    setFile(null);
  }

  if (loading) {
    return <main className="p-6 text-center">Loading...</main>;
  }

  if (!channel) {
    return <main className="p-6 text-center">Channel မတွေ့ပါ။</main>;
  }

  const selectedIsImage = file?.type.startsWith("image/");
  const selectedIsVideo = file?.type.startsWith("video/");
  const selectedIsPdf =
    file?.type === "application/pdf" ||
    file?.name.toLowerCase().endsWith(".pdf");


  return (
    <main className="mx-auto min-h-screen max-w-3xl space-y-5 bg-[#21191b] p-4 text-white">
      <header className="space-y-3">
        <Link href="/channels" className="text-sm text-[#E2C17D]">
          ← Channels
        </Link>

        <div className="flex items-center gap-3">
          {channel.avatar_path ? (
            <ChannelAvatar path={channel.avatar_path} />
          ) : (
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-[#791E30] text-2xl font-bold text-[#E2C17D]">
              {channel.title.slice(0, 1)}
            </div>
          )}

          <div className="min-w-0">
            <h1 className="text-2xl font-bold">{channel.title}</h1>
            <p className="text-sm text-[#E2C17D]">@{channel.username}</p>
          </div>
        </div>

        {channel.description && (
          <p className="text-sm text-white/70">{channel.description}</p>
        )}
      </header>

      <section className="flex items-center justify-between rounded-xl border border-[#B99558]/30 bg-white/5 p-4">
        <div>
          <p className="font-semibold">Channel Subscribers</p>
          <p className="text-sm text-white/60">{subscriberCount} ယောက်</p>
        </div>

        {!isAdmin && (
          <button
            onClick={toggleSubscription}
            disabled={membershipBusy}
            className="rounded-full bg-[#791E30] px-5 py-2 text-sm font-semibold disabled:opacity-50"
          >
            {membershipBusy
              ? "ခဏစောင့်ပါ..."
              : isSubscribed
                ? "Subscribed ✓"
                : "Subscribe"}
          </button>
        )}
      </section>

      {isAdmin && (
        <section className="space-y-3 rounded-xl border border-[#B99558]/40 bg-white/5 p-4">
          <h2 className="font-semibold text-[#E2C17D]">Post အသစ်တင်ရန်</h2>

          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="ဘာတွေမျှဝေချင်ပါသလဲ..."
            className="min-h-24 w-full rounded-lg border border-white/15 bg-black/20 p-3 text-sm outline-none"
          />

          <input
            type="file"
            accept="image/*,video/mp4,video/webm,video/quicktime,application/pdf,.pdf"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
            className="block w-full text-sm"
          />

          {file && (
            <div className="space-y-3 rounded-lg border border-[#B99558]/30 bg-black/20 p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="min-w-0 break-all text-xs text-[#E2C17D]">
                  {file.name}
                </p>
                <button
                  type="button"
                  onClick={clearSelectedFile}
                  className="shrink-0 text-sm text-red-400"
                >
                  ဖယ်ရှားမည်
                </button>
              </div>

              {selectedIsImage && previewUrl && (
                <img
                  src={previewUrl}
                  alt="Image preview"
                  className="max-h-72 w-full rounded-lg object-contain"
                />
              )}

              {selectedIsVideo && previewUrl && (
                <video
                  src={previewUrl}
                  controls
                  className="max-h-72 w-full rounded-lg"
                />
              )}

              {selectedIsPdf && previewUrl && (
                <div className="space-y-2">
                  <p className="text-sm">📄 PDF Preview</p>
                  <iframe
                    src={previewUrl}
                    title="PDF preview"
                    className="h-64 w-full rounded-lg bg-white"
                  />
                </div>
              )}
            </div>
          )}

          <button
            onClick={publish}
            disabled={busy || (!content.trim() && !file)}
            className="rounded-lg bg-[#791E30] px-5 py-2 font-semibold disabled:opacity-50"
          >
            {busy ? "တင်နေသည်..." : "Post တင်မည်"}
          </button>
        </section>
      )}

      {posts.map((post) => (
        <article
          key={post.id}
          className="space-y-3 rounded-xl border border-white/10 bg-white/5 p-4"
        >
          {post.is_pinned && (
            <p className="text-xs text-[#E2C17D]">📌 Pinned Post</p>
          )}

          {post.content && (
            <p className="whitespace-pre-wrap text-sm">{post.content}</p>
          )}

          {post.media_path && !mediaUrls[post.id] && (
            <p className="break-words rounded-lg bg-black/20 p-3 text-xs text-amber-300">
              Media URL မရရှိပါ။ {mediaErrors[post.id] || "ခဏစောင့်ပြီး ပြန်ဖွင့်ကြည့်ပါ။"}
            </p>
          )}

          {mediaUrls[post.id] && post.post_type === "image" && (
            <img
              src={mediaUrls[post.id]}
              alt="Channel post"
              loading="lazy"
              className="max-h-[520px] w-full rounded-lg object-contain"
            />
          )}

          {mediaUrls[post.id] && post.post_type === "video" && (
            <video
              src={mediaUrls[post.id]}
              controls
              playsInline
              preload="metadata"
              className="max-h-[520px] w-full rounded-lg bg-black"
            />
          )}

          {mediaUrls[post.id] && post.post_type === "file" && (
            <div className="space-y-2 rounded-lg bg-black/20 p-3">
              <p className="text-sm">📄 PDF / ဖိုင်</p>
              <iframe
                src={mediaUrls[post.id]}
                title="Channel PDF"
                className="h-[480px] w-full rounded-lg bg-white"
              />
              <a
                href={mediaUrls[post.id]}
                target="_blank"
                rel="noreferrer"
                className="inline-block text-sm text-[#E2C17D] underline"
              >
                PDF ဖွင့်ရန် / Download
              </a>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-white/50">
            <span>{new Date(post.created_at).toLocaleString()}</span>
            <span>👁 {post.views_count || 0}</span>
          </div>

          <PostReactions postId={post.id} />

          {isAdmin && (
            <div className="flex flex-wrap gap-3 border-t border-white/10 pt-3 text-xs">
              <button
                onClick={() => editPost(post)}
                className="text-[#E2C17D]"
              >
                ပြင်ရန်
              </button>
              <button
                onClick={() => togglePin(post)}
                className="text-[#E2C17D]"
              >
                {post.is_pinned ? "Unpin" : "Pin"}
              </button>
              <button
                onClick={() => deletePost(post)}
                className="text-red-400"
              >
                ဖျက်ရန်
              </button>
            </div>
          )}
        </article>
      ))}

      {posts.length === 0 && (
        <p className="py-10 text-center text-sm text-white/50">
          ဒီ Channel မှာ Post မရှိသေးပါ။
        </p>
      )}
    </main>
  );
}

function ChannelAvatar({ path }: { path: string }) {
  const [url, setUrl] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    let active = true;

    async function loadAvatar() {
      const { data, error } = await supabase.storage
        .from("channel-media")
        .createSignedUrl(path, 3600);

      if (error) {
        console.error("Channel avatar URL error:", error.message);
        if (active) setErrorMessage(error.message);
        return;
      }

      if (active && data?.signedUrl) {
        setUrl(data.signedUrl);
      }
    }

    loadAvatar();

    return () => {
      active = false;
    };
  }, [path]);

  if (!url) {
    return (
      <div
        title={errorMessage || "Channel avatar"}
        className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-[#791E30] text-xl text-[#E2C17D]"
      >
        ◉
      </div>
    );
  }

  return (
    <img
      src={url}
      alt="Channel avatar"
      className="h-16 w-16 shrink-0 rounded-full border border-[#B99558]/50 object-cover"
    />
  );
}
