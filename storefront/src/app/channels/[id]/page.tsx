"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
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
  content: string | null;
  post_type: string;
  media_path: string | null;
  media_mime: string | null;
  media_name: string | null;
  views_count: number;
  is_pinned: boolean;
  created_at: string;
  media_url?: string;
};

export default function ChannelDetailPage() {
  const params = useParams();
  const router = useRouter();
  const channelId = String(params.id);

  const [userId, setUserId] = useState("");
  const [channel, setChannel] = useState<Channel | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [joined, setJoined] = useState(false);
  const [content, setContent] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) {
      router.push("/login");
      return;
    }

    const uid = auth.user.id;
    setUserId(uid);

    const { data: channelData, error: channelError } = await supabase
      .from("channels")
      .select("id,title,username,description,owner_id")
      .eq("id", channelId)
      .single();

    if (channelError || !channelData) {
      setChannel(null);
      setLoading(false);
      return;
    }

    setChannel(channelData);

    const { data: member } = await supabase
      .from("channel_members")
      .select("role")
      .eq("channel_id", channelId)
      .eq("user_id", uid)
      .maybeSingle();

    const admin =
      channelData.owner_id === uid ||
      member?.role === "owner" ||
      member?.role === "admin";

    setJoined(!!member);
    setIsAdmin(admin);

    const { data: postData, error } = await supabase
      .from("channel_posts")
      .select("*")
      .eq("channel_id", channelId)
      .order("is_pinned", { ascending: false })
      .order("created_at", { ascending: false });

    if (!error && postData) {
      const prepared = await Promise.all(
        (postData as Post[]).map(async (post) => {
          if (!post.media_path) return post;

          const { data } = await supabase.storage
            .from("channel-media")
            .createSignedUrl(post.media_path, 3600);

          return { ...post, media_url: data?.signedUrl };
        })
      );

      setPosts(prepared);
    }

    setLoading(false);
  }, [channelId, router]);

  useEffect(() => {
    load();

    const realtime = supabase
      .channel(`channel-detail-${channelId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "channel_posts",
          filter: `channel_id=eq.${channelId}`,
        },
        load
      )
      .subscribe();

    const timer = setInterval(() => {
      load();
    }, 10000);

    const membersRealtime = supabase
      .channel(`channel-members-${channelId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "channel_members",
          filter: `channel_id=eq.${channelId}`,
        },
        load
      )
      .subscribe();

    return () => {
      clearInterval(timer);
      supabase.removeChannel(realtime);
      supabase.removeChannel(membersRealtime);
    };
  }, [load, channelId]);

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl("");
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  const joinChannel = async () => {
    if (!userId) return;

    const { error } = await supabase.from("channel_members").insert({
      channel_id: channelId,
      user_id: userId,
      role: "subscriber",
    });

    if (error) {
      alert(error.message);
    } else {
      await load();
    }
  };

  const leaveChannel = async () => {
    if (!userId || isAdmin) return;

    const { error } = await supabase
      .from("channel_members")
      .delete()
      .eq("channel_id", channelId)
      .eq("user_id", userId);

    if (error) alert(error.message);
    else await load();
  };

  const createPost = async () => {
    if ((!content.trim() && !selectedFile) || !isAdmin || sending) return;

    setSending(true);
    let mediaPath: string | null = null;
    let mediaMime: string | null = null;
    let mediaName: string | null = null;
    let postType = "text";

    if (selectedFile) {
      const file = selectedFile;
      const allowed =
        file.type.startsWith("image/") ||
        file.type.startsWith("video/") ||
        file.type === "application/pdf";

      if (!allowed) {
        alert("Photo, Video သို့မဟုတ် PDF ဖိုင်သာ ရွေးပါ။");
        setSending(false);
        return;
      }

      if (file.size > 500 * 1024 * 1024) {
        alert("ဖိုင်အရွယ်အစား 500MB ထက် မကျော်ရပါ။");
        setSending(false);
        return;
      }

      const extension = file.name.split(".").pop()?.toLowerCase() || "file";
      mediaPath = `${channelId}/${userId}/${Date.now()}.${extension}`;
      mediaMime = file.type;
      mediaName = file.name;
      postType = file.type.startsWith("image/")
        ? "image"
        : file.type.startsWith("video/")
          ? "video"
          : "file";

      const { error: uploadError } = await supabase.storage
        .from("channel-media")
        .upload(mediaPath, file);

      if (uploadError) {
        alert(uploadError.message);
        setSending(false);
        return;
      }
    }

    const { error } = await supabase.from("channel_posts").insert({
      channel_id: channelId,
      author_id: userId,
      content: content.trim() || null,
      post_type: postType,
      media_path: mediaPath,
      media_mime: mediaMime,
      media_name: mediaName,
    });

    if (error) {
      alert(error.message);
    } else {
      setContent("");
      setSelectedFile(null);
      await load();
    }

    setSending(false);
  };

  if (loading) {
    return <main className="p-6 text-center">Loading...</main>;
  }

  if (!channel) {
    return (
      <main className="p-6 text-center">
        Channel ကို ရှာမတွေ့ပါ။
        <p><Link href="/channels">Channels သို့ ပြန်သွားရန်</Link></p>
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-screen max-w-2xl bg-[#F7F1E8] p-4 text-[#302326]">
      <Link href="/channels" className="text-sm text-[#861D2B]">
        ← Channels
      </Link>

      <section className="my-4 rounded-2xl bg-white p-5 shadow-sm">
        <h1 className="text-2xl font-bold text-[#861D2B]">
          {channel.title}
        </h1>
        <p className="mt-1 text-sm text-gray-500">
          @{channel.username}
        </p>

        {channel.description && (
          <p className="mt-3 whitespace-pre-wrap">{channel.description}</p>
        )}

        <div className="mt-4 flex flex-wrap gap-2">
          {isAdmin ? (
            <span className="rounded-full bg-amber-100 px-3 py-1 text-sm">
              Channel Admin
            </span>
          ) : joined ? (
            <button
              onClick={leaveChannel}
              className="rounded-full border border-[#861D2B] px-4 py-2 text-sm text-[#861D2B]"
            >
              Unsubscribe
            </button>
          ) : (
            <button
              onClick={joinChannel}
              className="rounded-full bg-[#861D2B] px-4 py-2 text-sm text-white"
            >
              Subscribe
            </button>
          )}
        </div>
      </section>

      {isAdmin && (
        <section className="mb-4 rounded-2xl bg-white p-4 shadow-sm">
          <h2 className="mb-3 font-bold">Channel Post တင်ရန်</h2>
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="စာရေးပါ..."
            rows={4}
            className="w-full rounded-xl border p-3 outline-none focus:border-[#861D2B]"
          />

          <input
            type="file"
            accept="image/*,video/mp4,video/webm,video/quicktime,application/pdf"
            onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
            className="mt-3 block w-full text-sm"
          />

          {selectedFile && previewUrl && (
            <div className="mt-3 rounded-xl border bg-[#F7F1E8] p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="break-all text-sm">{selectedFile.name}</span>
                <button
                  type="button"
                  onClick={() => setSelectedFile(null)}
                  className="text-sm text-red-700"
                >
                  ဖယ်မည် ✕
                </button>
              </div>

              {selectedFile.type.startsWith("image/") && (
                <img src={previewUrl} alt="Photo Preview"
                  className="max-h-80 w-full rounded-lg object-contain" />
              )}

              {selectedFile.type.startsWith("video/") && (
                <video src={previewUrl} controls
                  className="max-h-80 w-full rounded-lg" />
              )}

              {selectedFile.type === "application/pdf" && (
                <iframe src={previewUrl} title="PDF Preview"
                  className="h-80 w-full rounded-lg bg-white" />
              )}
            </div>
          )}

          <button
            onClick={createPost}
            disabled={(!content.trim() && !selectedFile) || sending}
            className="mt-3 rounded-xl bg-[#861D2B] px-5 py-2 text-white disabled:opacity-50"
          >
            {sending ? "တင်နေသည်..." : "Post တင်မည်"}
          </button>
        </section>
      )}

      <h2 className="mb-3 font-bold">Channel Posts</h2>

      {posts.length === 0 ? (
        <div className="rounded-2xl bg-white p-6 text-center text-gray-500">
          Post မရှိသေးပါ။
        </div>
      ) : (
        <div className="space-y-4">
          {posts.map((post) => (
            <article
              key={post.id}
              className="rounded-2xl bg-white p-4 shadow-sm"
            >
              {post.is_pinned && (
                <p className="mb-2 text-xs font-bold text-[#B99558]">
                  📌 Pinned Post
                </p>
              )}

              {post.content && (
                <p className="whitespace-pre-wrap break-words">
                  {post.content}
                </p>
              )}

              {post.media_url && post.media_mime?.startsWith("image/") && (
                <img
                  src={post.media_url}
                  alt={post.media_name || "Channel media"}
                  className="mt-3 max-h-[500px] w-full rounded-xl object-contain"
                />
              )}

              {post.media_url && post.media_mime?.startsWith("video/") && (
                <video
                  src={post.media_url}
                  controls
                  className="mt-3 max-h-[500px] w-full rounded-xl"
                />
              )}

              {post.media_url &&
                !post.media_mime?.startsWith("image/") &&
                !post.media_mime?.startsWith("video/") && (
                  <a
                    href={post.media_url}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-3 block break-all text-[#861D2B] underline"
                  >
                    📎 {post.media_name || "ဖိုင်ကြည့်ရန်"}
                  </a>
                )}

              <div className="mt-3 border-t pt-2">
                <PostReactions postId={post.id} />
              </div>

              <p className="mt-2 text-xs text-gray-400">
                {new Date(post.created_at).toLocaleString()}
              </p>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
