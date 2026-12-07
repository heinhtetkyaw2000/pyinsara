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
};

type Post = {
  id: string;
  channel_id: string;
  author_id: string;
  post_type: string;
  content: string | null;
  media_path: string | null;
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
  const [loading, setLoading] = useState(true);
  const [content, setContent] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [subscriberCount, setSubscriberCount] = useState(0);
  const [membershipBusy, setMembershipBusy] = useState(false);

  const isAdmin = role === "owner" || role === "admin";
  const recordedViews = useRef(new Set<string>());

  const load = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser();
    setUserId(user?.id || "");

    const { data: channelData } = await supabase
      .from("channels")
      .select("id,title,username,description,owner_id")
      .eq("id", id)
      .maybeSingle();

    setChannel(channelData);

    let memberRole = "";
    if (user) {
      const { data: member } = await supabase
        .from("channel_members")
        .select("role")
        .eq("channel_id", id)
        .eq("user_id", user.id)
        .maybeSingle();

      memberRole = channelData?.owner_id === user.id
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

    const { data: postData } = await supabase
      .from("channel_posts")
      .select("*")
      .eq("channel_id", id)
      .order("created_at", { ascending: false });

    const list = (postData || []) as Post[];
    setPosts(list);

    const urls: Record<string, string> = {};
    for (const post of list) {
      if (post.media_path) {
        const { data } = await supabase.storage
          .from("channel-media")
          .createSignedUrl(post.media_path, 3600);

        if (data?.signedUrl) urls[post.id] = data.signedUrl;
      }
    }

    setMediaUrls(urls);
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
      }, load)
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
    return () => { active = false; };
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

    if (file) {
      const isImage = file.type.startsWith("image/");
      const isVideo = file.type.startsWith("video/");
      const isPdf = file.type === "application/pdf";

      if (!isImage && !isVideo && !isPdf) {
        alert("ပုံ၊ ဗီဒီယို သို့မဟုတ် PDF ဖိုင်သာ တင်နိုင်ပါတယ်။");
        setBusy(false);
        return;
      }

      postType = isImage ? "image" : isVideo ? "video" : "file";
      const path = `${id}/${crypto.randomUUID()}-${file.name}`;

      const { error } = await supabase.storage
        .from("channel-media")
        .upload(path, file);

      if (error) {
        alert(error.message);
        setBusy(false);
        return;
      }

      mediaPath = path;
    }

    const { error } = await supabase
      .from("channel_posts")
      .insert({
        channel_id: id,
        author_id: userId,
        post_type: postType,
        content: content.trim() || null,
        media_path: mediaPath,
      });

    if (error) {
      alert(error.message);
    } else {
      setContent("");
      setFile(null);
      await load();
    }

    setBusy(false);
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
    if (!isAdmin || !window.confirm("ဒီ Post ကို ဖျက်မှာ သေချာပါသလား။")) return;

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
      await supabase.storage.from("channel-media").remove([post.media_path]);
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

  if (loading) {
    return <main className="p-6 text-center">Loading...</main>;
  }

  if (!channel) {
    return <main className="p-6 text-center">Channel မတွေ့ပါ။</main>;
  }

  return (
    <main className="mx-auto min-h-screen max-w-3xl space-y-5 bg-[#21191b] p-4 text-white">
      <header className="space-y-2">
        <Link href="/channels" className="text-sm text-[#E2C17D]">
          ← Channels
        </Link>
        <h1 className="text-2xl font-bold">{channel.title}</h1>
        <p className="text-sm text-[#E2C17D]">@{channel.username}</p>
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
            accept="image/*,video/mp4,video/webm,video/quicktime,application/pdf"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
            className="block w-full text-sm"
          />
          {file && (
            <p className="text-xs text-[#E2C17D]">{file.name}</p>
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

          {mediaUrls[post.id] && post.post_type === "image" && (
            <img
              src={mediaUrls[post.id]}
              alt="Channel post"
              className="max-h-[520px] w-full rounded-lg object-contain"
            />
          )}

          {mediaUrls[post.id] && post.post_type === "video" && (
            <video
              src={mediaUrls[post.id]}
              controls
              className="max-h-[520px] w-full rounded-lg"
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
                download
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
              <button onClick={() => editPost(post)} className="text-[#E2C17D]">
                ပြင်ရန်
              </button>
              <button onClick={() => togglePin(post)} className="text-[#E2C17D]">
                {post.is_pinned ? "Unpin" : "Pin"}
              </button>
              <button onClick={() => deletePost(post)} className="text-red-400">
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
