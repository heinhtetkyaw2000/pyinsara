"use client";

import { useEffect, useRef, useState, FormEvent, ChangeEvent } from "react";
import { supabase } from "@/lib/supabase";

type Reaction = "love" | "funny" | "sad" | "wow" | "angry" | "thanks";

type MediaItem = {
  id: string;
  media_path: string;
  media_type: string;
  url: string;
};

type CommentItem = {
  id: string;
  post_id: string;
  user_id: string;
  content: string;
  created_at: string;
  author: string;
};

type Post = {
  id: string;
  user_id: string;
  content: string;
  media_type: string | null;
  media_path: string | null;
  created_at: string;
  author: string;
  avatar: string | null;
  media: MediaItem[];
  myReaction: Reaction | null;
  reactionCounts: Record<Reaction, number>;
  comments: CommentItem[];
  shareCount: number;
};

const reactions: { id: Reaction; label: string }[] = [
  { id: "love", label: "ချစ်တယ်" },
  { id: "funny", label: "ရယ်ရတယ်" },
  { id: "sad", label: "ဝမ်းနည်း" },
  { id: "wow", label: "အံ့ဩ" },
  { id: "angry", label: "စိတ်ဆိုး" },
  { id: "thanks", label: "ကျေးဇူး" },
];

const emptyCounts = (): Record<Reaction, number> => ({
  love: 0,
  funny: 0,
  sad: 0,
  wow: 0,
  angry: 0,
  thanks: 0,
});

function formatDate(value: string) {
  return new Date(value).toLocaleString("my-MM", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function getInitial(name: string) {
  return name?.trim()?.charAt(0) || "P";
}

export default function SocialPage() {
  const [user, setUser] = useState<any>(null);
  const [profileName, setProfileName] = useState("Pyinsara User");
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [content, setContent] = useState("");
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState("");
  const [openReaction, setOpenReaction] = useState<string | null>(null);
  const [commentInputs, setCommentInputs] = useState<Record<string, string>>({});
  const [showComments, setShowComments] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;

    async function start() {
      const { data, error: authError } = await supabase.auth.getUser();

      if (!active) return;

      if (authError || !data.user) {
        setUser(null);
        setLoading(false);
        return;
      }

      setUser(data.user);

      const { data: profile } = await supabase
        .from("profiles")
        .select("full_name")
        .eq("id", data.user.id)
        .maybeSingle();

      if (profile?.full_name) setProfileName(profile.full_name);

      await loadPosts(data.user.id);
    }

    start();

    const { data: listener } = supabase.auth.onAuthStateChange(() => {
      start();
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    const urls = selectedFiles.map((file) => URL.createObjectURL(file));
    setPreviews(urls);

    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, [selectedFiles]);

  async function loadPosts(userId: string) {
    setLoading(true);
    setError("");

    try {
      const { data: postRows, error: postError } = await supabase
        .from("social_posts")
        .select("id,user_id,content,media_type,media_path,created_at")
        .order("created_at", { ascending: false })
        .limit(50);

      if (postError) throw postError;

      const rows = postRows || [];
      if (rows.length === 0) {
        setPosts([]);
        setLoading(false);
        return;
      }

      const ids = rows.map((p: any) => p.id);
      const userIds = [...new Set(rows.map((p: any) => p.user_id))];

      const [profilesResult, mediaResult, likesResult, commentsResult, sharesResult] =
        await Promise.all([
          supabase.from("profiles").select("id,full_name,avatar_path").in("id", userIds),
          supabase.from("social_post_media").select("*").in("post_id", ids).order("sort_order"),
          supabase.from("social_likes").select("post_id,user_id,reaction_type").in("post_id", ids),
          supabase.from("social_comments").select("*").in("post_id", ids).order("created_at"),
          supabase.from("social_shares").select("post_id").in("post_id", ids),
        ]);

      if (mediaResult.error) throw mediaResult.error;
      if (likesResult.error) throw likesResult.error;
      if (commentsResult.error) throw commentsResult.error;

      const profiles = profilesResult.data || [];
      const mediaRows = mediaResult.data || [];
      const likes = likesResult.data || [];
      const commentRows = commentsResult.data || [];
      const shares = sharesResult.data || [];

      const signedMedia = await Promise.all(
        mediaRows.map(async (item: any) => {
          const { data } = await supabase.storage
            .from("social-media")
            .createSignedUrl(item.media_path, 60 * 60);

          return {
            ...item,
            url: data?.signedUrl || "",
          };
        })
      );

      const legacyMedia = await Promise.all(
        rows
          .filter((p: any) => p.media_path && !mediaRows.some((m: any) => m.post_id === p.id))
          .map(async (p: any) => {
            const { data } = await supabase.storage
              .from("social-media")
              .createSignedUrl(p.media_path, 60 * 60);

            return {
              id: `legacy-${p.id}`,
              post_id: p.id,
              media_path: p.media_path,
              media_type: p.media_type || "image",
              url: data?.signedUrl || "",
            };
          })
      );

      const result: Post[] = rows.map((p: any) => {
        const profile = profiles.find((x: any) => x.id === p.user_id);
        const postMedia = [
          ...signedMedia.filter((m: any) => m.post_id === p.id),
          ...legacyMedia.filter((m: any) => m.id === `legacy-${p.id}`),
        ];

        const counts = emptyCounts();
        likes
          .filter((like: any) => like.post_id === p.id)
          .forEach((like: any) => {
            if (like.reaction_type in counts) {
              counts[like.reaction_type as Reaction]++;
            }
          });

        const myLike = likes.find(
          (like: any) => like.post_id === p.id && like.user_id === userId
        );

        const postComments = commentRows
          .filter((c: any) => c.post_id === p.id)
          .map((c: any) => {
            const authorProfile = profiles.find((x: any) => x.id === c.user_id);
            return {
              ...c,
              author: authorProfile?.full_name || "Pyinsara User",
            };
          });

        return {
          ...p,
          author: profile?.full_name || "Pyinsara User",
          avatar: profile?.avatar_path || null,
          media: postMedia,
          myReaction: myLike?.reaction_type || null,
          reactionCounts: counts,
          comments: postComments,
          shareCount: shares.filter((s: any) => s.post_id === p.id).length,
        };
      });

      setPosts(result);
    } catch (err: any) {
      setError(err.message || "Post များဖတ်ရာတွင် အမှားရှိနေပါသည်။");
    } finally {
      setLoading(false);
    }
  }

  function handleFiles(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    const allFiles = [...selectedFiles, ...files];
    const imageFiles = allFiles.filter((f) => f.type.startsWith("image/"));
    const otherFiles = allFiles.filter(
      (f) => f.type.startsWith("video/") || f.type.startsWith("audio/")
    );

    if (imageFiles.length && otherFiles.length) {
      setError("ပုံများနှင့် Video/Audio ကို Post တစ်ခုတည်းတွင် ရောမတင်နိုင်ပါ။");
      e.target.value = "";
      return;
    }

    if (imageFiles.length > 10) {
      setError("Post တစ်ခုတွင် ပုံ ၁၀ ပုံအထိသာ တင်နိုင်ပါသည်။");
      e.target.value = "";
      return;
    }

    if (otherFiles.length > 1 || allFiles.some(
      (f) => !f.type.startsWith("image/") &&
        !f.type.startsWith("video/") &&
        !f.type.startsWith("audio/")
    )) {
      setError("ပုံ၊ Video သို့မဟုတ် Audio ဖိုင်များကိုသာ ရွေးချယ်ပါ။");
      e.target.value = "";
      return;
    }

    setError("");
    setSelectedFiles(allFiles);
    e.target.value = "";
  }

  async function createPost(e: FormEvent) {
    e.preventDefault();
    if (!user || posting) return;

    if (!content.trim() && selectedFiles.length === 0) {
      setError("စာသား သို့မဟုတ် ပုံ/Video/Audio တစ်ခုခု ထည့်ပါ။");
      return;
    }

    setPosting(true);
    setError("");

    let createdPostId: string | null = null;
    const uploadedPaths: string[] = [];

    try {
      const firstFile = selectedFiles[0];
      const mediaType = firstFile
        ? firstFile.type.startsWith("image/")
          ? "image"
          : firstFile.type.startsWith("video/")
            ? "video"
            : "audio"
        : null;

      const { data: post, error: insertError } = await supabase
        .from("social_posts")
        .insert({
          user_id: user.id,
          content: content.trim(),
          media_type: mediaType,
          media_path: null,
          visibility: "public",
        })
        .select("id")
        .single();

      if (insertError) throw insertError;
      createdPostId = post.id;

      if (selectedFiles.length) {
        const mediaRows = [];

        for (let i = 0; i < selectedFiles.length; i++) {
          const file = selectedFiles[i];
          const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
          const path = `${user.id}/${createdPostId}/${Date.now()}-${i}-${safeName}`;

          const { error: uploadError } = await supabase.storage
            .from("social-media")
            .upload(path, file, {
              cacheControl: "3600",
              upsert: false,
              contentType: file.type,
            });

          if (uploadError) throw uploadError;
          uploadedPaths.push(path);

          mediaRows.push({
            post_id: createdPostId,
            user_id: user.id,
            media_path: path,
            media_type: mediaType,
            sort_order: i,
          });
        }

        const { error: mediaError } = await supabase
          .from("social_post_media")
          .insert(mediaRows);

        if (mediaError) throw mediaError;

        const { error: updateError } = await supabase
          .from("social_posts")
          .update({
            media_path: uploadedPaths[0],
            media_type: mediaType,
          })
          .eq("id", createdPostId)
          .eq("user_id", user.id);

        if (updateError) throw updateError;
      }

      setContent("");
      setSelectedFiles([]);
      if (fileInput.current) fileInput.current.value = "";
      await loadPosts(user.id);
    } catch (err: any) {
      if (uploadedPaths.length) {
        await supabase.storage.from("social-media").remove(uploadedPaths);
      }
      if (createdPostId) {
        await supabase.from("social_posts").delete().eq("id", createdPostId);
      }
      setError(err.message || "Post တင်၍ မရပါ။");
    } finally {
      setPosting(false);
    }
  }

  async function selectReaction(post: Post, reaction: Reaction) {
    if (!user || busy) return;
    setBusy(post.id);
    setError("");

    try {
      if (post.myReaction === reaction) {
        const { error } = await supabase
          .from("social_likes")
          .delete()
          .eq("post_id", post.id)
          .eq("user_id", user.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("social_likes")
          .upsert(
            {
              post_id: post.id,
              user_id: user.id,
              reaction_type: reaction,
            },
            { onConflict: "post_id,user_id" }
          );
        if (error) throw error;
      }

      setOpenReaction(null);
      await loadPosts(user.id);
    } catch (err: any) {
      setError(`Reaction မလုပ်နိုင်ပါ: ${err.message}`);
    } finally {
      setBusy(null);
    }
  }

  async function addComment(post: Post) {
    if (!user || busy) return;
    const value = (commentInputs[post.id] || "").trim();
    if (!value) return;

    setBusy(post.id);
    setError("");

    try {
      const { error } = await supabase.from("social_comments").insert({
        post_id: post.id,
        user_id: user.id,
        content: value,
      });
      if (error) throw error;

      setCommentInputs((old) => ({ ...old, [post.id]: "" }));
      await loadPosts(user.id);
      setShowComments(post.id);
    } catch (err: any) {
      setError(`Comment မတင်နိုင်ပါ: ${err.message}`);
    } finally {
      setBusy(null);
    }
  }

  async function deleteComment(comment: CommentItem) {
    if (!user || comment.user_id !== user.id) return;

    const { error } = await supabase
      .from("social_comments")
      .delete()
      .eq("id", comment.id)
      .eq("user_id", user.id);

    if (error) {
      setError(error.message);
      return;
    }
    await loadPosts(user.id);
  }

  async function deletePost(post: Post) {
    if (!user || post.user_id !== user.id) return;
    if (!window.confirm("ဒီ Post ကို ဖျက်မှာ သေချာပါသလား။")) return;

    setError("");
    try {
      const paths = post.media.map((m) => m.media_path).filter(Boolean);
      if (paths.length) {
        const { error: storageError } = await supabase.storage
          .from("social-media")
          .remove(paths);
        if (storageError) throw storageError;
      }

      const { error } = await supabase
        .from("social_posts")
        .delete()
        .eq("id", post.id)
        .eq("user_id", user.id);

      if (error) throw error;
      await loadPosts(user.id);
    } catch (err: any) {
      setError(`Post ဖျက်၍မရပါ: ${err.message}`);
    }
  }

  async function sharePost(post: Post) {
    if (!user) return;

    const url = `${window.location.origin}/social?post=${post.id}`;
    const shareData = {
      title: "Pyinsara Social",
      text: post.content || "Pyinsara မှ Post တစ်ခု",
      url,
    };

    try {
      if (navigator.share) {
        await navigator.share(shareData);
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(url);
        alert("Post Link ကို Copy ကူးပြီးပါပြီ။");
      } else {
        window.prompt("ဒီ Link ကို Copy ကူးပါ", url);
      }

      const { error } = await supabase.from("social_shares").upsert(
        { post_id: post.id, user_id: user.id },
        { onConflict: "post_id,user_id" }
      );
      if (error) throw error;

      await loadPosts(user.id);
    } catch (err: any) {
      if (err.name !== "AbortError") {
        setError(`Share မအောင်မြင်ပါ: ${err.message}`);
      }
    }
  }

  async function signIn() {
    await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin },
    });
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-[#171315] text-white flex items-center justify-center">
        <div className="text-center">
          <div className="text-4xl mb-3">🦉</div>
          <p className="text-[#C5A15E]">Pyinsara Social ဖွင့်နေပါသည်...</p>
        </div>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="min-h-screen bg-[#171315] text-white flex items-center justify-center p-5">
        <section className="w-full max-w-md rounded-3xl border border-[#C5A15E]/30 bg-[#292324] p-8 text-center shadow-2xl">
          <div className="text-6xl mb-4">🦉</div>
          <h1 className="text-3xl font-black text-[#C5A15E]">Pyinsara Social</h1>
          <p className="mt-3 text-gray-300">မိတ်ဆွေများနှင့် မျှဝေ၊ ဆက်သွယ်၊ ပျော်ရွှင်လိုက်ပါ။</p>
          <button
            onClick={signIn}
            className="mt-7 w-full rounded-xl bg-[#791E30] py-3 font-bold text-white"
          >
            အကောင့်ဝင်ရန်
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#171315] text-white pb-28">
      <div className="mx-auto max-w-5xl px-3 sm:px-5">
        <header className="sticky top-0 z-30 -mx-3 border-b border-[#C5A15E]/20 bg-[#171315]/95 px-4 py-3 backdrop-blur sm:-mx-5 sm:px-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-black tracking-tight text-[#C5A15E]">
                Pyinsara <span className="text-white">Social</span>
              </h1>
              <p className="text-xs text-gray-400">မျှဝေခြင်း • ချစ်ခြင်း • ဆက်သွယ်ခြင်း</p>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex h-10 w-10 items-center justify-center rounded-full border border-[#C5A15E]/50 bg-[#791E30] font-bold">
                {getInitial(profileName)}
              </div>
              <div className="hidden sm:block">
                <p className="text-sm font-bold">{profileName}</p>
                <p className="text-xs text-gray-400">Pyinsara Member</p>
              </div>
            </div>
          </div>
        </header>

        {error && (
          <div className="mt-4 flex items-start justify-between gap-3 rounded-xl border border-red-500/30 bg-red-950/40 p-3 text-sm text-red-200">
            <span>{error}</span>
            <button onClick={() => setError("")} className="font-bold">✕</button>
          </div>
        )}

        <section className="mt-5 overflow-hidden rounded-2xl border border-[#C5A15E]/30 bg-gradient-to-br from-[#791E30] to-[#292324] p-5 shadow-xl">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold tracking-widest text-[#E8C985]">WELCOME TO</p>
              <h2 className="mt-1 text-2xl font-black">ပဉ္စရာ လူမှုကွန်ရက်</h2>
              <p className="mt-2 text-sm text-white/80">သင့်ရဲ့ အမှတ်တရတွေကို မျှဝေလိုက်ပါ။</p>
            </div>
            <div className="text-5xl">🦉</div>
          </div>
          <div className="mt-4 flex gap-5 text-sm">
            <span><b className="text-[#E8C985]">{posts.length}</b> Posts</span>
            <span><b className="text-[#E8C985]">{posts.reduce((n, p) => n + p.comments.length, 0)}</b> Comments</span>
          </div>
        </section>

        <form onSubmit={createPost} className="mt-5 rounded-2xl border border-[#C5A15E]/25 bg-[#292324] p-4 shadow-lg">
          <div className="mb-3 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#791E30] text-lg font-bold">
              {getInitial(profileName)}
            </div>
            <div>
              <p className="font-bold">{profileName}</p>
              <p className="text-xs text-gray-400">ဘာတွေ မျှဝေချင်ပါသလဲ။</p>
            </div>
          </div>

          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="သင့်ရဲ့ အတွေးအမြင်၊ ဓာတ်ပုံ၊ အမှတ်တရတွေ ရေးသားမျှဝေပါ..."
            rows={3}
            className="w-full resize-y rounded-xl border border-white/10 bg-[#171315] p-3 text-sm text-white outline-none placeholder:text-gray-500 focus:border-[#C5A15E]"
          />

          {selectedFiles.length > 0 && (
            <div className="mt-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-sm font-bold text-[#E8C985]">
                  ရွေးထားသောဖိုင် ({selectedFiles.length})
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedFiles([])}
                  className="text-xs text-red-300"
                >
                  အားလုံးဖယ်ရှားရန်
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {selectedFiles.map((file, index) => (
                  <div key={`${file.name}-${index}`} className="relative overflow-hidden rounded-xl border border-white/10 bg-black">
                    {file.type.startsWith("image/") ? (
                      <img src={previews[index]} alt={file.name} className="h-36 w-full object-cover" />
                    ) : file.type.startsWith("video/") ? (
                      <video src={previews[index]} controls className="h-36 w-full object-contain" />
                    ) : (
                      <div className="flex h-36 flex-col items-center justify-center gap-2 p-2 text-center">
                        <span className="text-4xl">🎵</span>
                        <span className="break-all text-xs">{file.name}</span>
                        <audio src={previews[index]} controls className="w-full" />
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => setSelectedFiles((old) => old.filter((_, i) => i !== index))}
                      className="absolute right-2 top-2 rounded-full bg-black/80 px-2 py-1 text-xs text-white"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                className="rounded-lg border border-[#C5A15E]/30 px-3 py-2 text-sm text-[#E8C985]"
              >
                📷 ပုံ / Video / Audio
              </button>
              <input
                ref={fileInput}
                type="file"
                accept="image/*,video/*,audio/*"
                multiple
                onChange={handleFiles}
                className="hidden"
              />
              <span className="self-center text-xs text-gray-500">ပုံ ၁၀ ပုံအထိ</span>
            </div>
            <button
              type="submit"
              disabled={posting}
              className="rounded-xl bg-[#791E30] px-6 py-2.5 text-sm font-bold text-white shadow-lg disabled:opacity-50"
            >
              {posting ? "တင်နေသည်..." : "မျှဝေမည်"}
            </button>
          </div>
        </form>

        <div className="mb-3 mt-7 flex items-center justify-between">
          <h2 className="text-lg font-black text-[#E8C985]">သတင်းစီးကြောင်း</h2>
          <button
            onClick={() => loadPosts(user.id)}
            className="rounded-lg border border-[#C5A15E]/30 px-3 py-1.5 text-xs text-[#E8C985]"
          >
            ↻ ပြန်ဖတ်ရန်
          </button>
        </div>

        {posts.length === 0 && (
          <div className="rounded-2xl border border-white/10 bg-[#292324] p-8 text-center">
            <div className="text-5xl">🦉</div>
            <p className="mt-3 font-bold">ပထမဆုံး Post ကို မျှဝေလိုက်ပါ။</p>
            <p className="mt-1 text-sm text-gray-400">သင့်ရဲ့ မိတ်ဆွေတွေနဲ့ အမှတ်တရတွေ မျှဝေနိုင်ပါပြီ။</p>
          </div>
        )}

        <div className="space-y-4">
          {posts.map((post) => (
            <article key={post.id} className="overflow-hidden rounded-2xl border border-[#C5A15E]/20 bg-[#292324] shadow-lg">
              <div className="flex items-start justify-between gap-3 p-4">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#C5A15E]/40 bg-[#791E30] text-lg font-bold">
                    {getInitial(post.author)}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate font-bold">{post.author}</p>
                    <p className="text-xs text-gray-400">{formatDate(post.created_at)}</p>
                  </div>
                </div>
                {post.user_id === user.id && (
                  <button
                    onClick={() => deletePost(post)}
                    className="shrink-0 rounded-lg px-2 py-1 text-xs text-red-300 hover:bg-red-950/40"
                  >
                    ဖျက်ရန်
                  </button>
                )}
              </div>

              {post.content && (
                <p className="whitespace-pre-wrap px-4 pb-4 text-sm leading-7">{post.content}</p>
              )}

              {post.media.length > 0 && (
                <div className={`grid gap-1 ${post.media.length === 1 ? "grid-cols-1" : post.media.length === 2 ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3"}`}>
                  {post.media.map((media) => (
                    <div key={media.id} className="flex min-h-28 items-center justify-center overflow-hidden bg-black">
                      {media.url ? (
                        media.media_type === "video" ? (
                          <video src={media.url} controls className="max-h-[520px] w-full object-contain" />
                        ) : media.media_type === "audio" ? (
                          <div className="w-full p-4">
                            <div className="mb-2 text-center text-3xl">🎵</div>
                            <audio src={media.url} controls className="w-full" />
                          </div>
                        ) : (
                          <img src={media.url} alt="Post media" className="max-h-[520px] w-full object-contain" />
                        )
                      ) : (
                        <p className="p-4 text-xs text-gray-400">Media ကို ဖွင့်မရပါ။</p>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3 text-xs text-gray-400">
                <span>
                  {Object.values(post.reactionCounts).reduce((a, b) => a + b, 0)} Reactions
                </span>
                <div className="flex gap-3">
                  <button onClick={() => setShowComments(showComments === post.id ? null : post.id)}>
                    {post.comments.length} Comments
                  </button>
                  <span>{post.shareCount} Shares</span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1 p-2">
                <div className="relative">
                  <button
                    onClick={() => setOpenReaction(openReaction === post.id ? null : post.id)}
                    className="flex w-full items-center justify-center gap-2 rounded-lg py-2 text-sm hover:bg-white/5"
                  >
                    {post.myReaction ? (
                      <img src={`/owls/${post.myReaction}.webp`} alt={post.myReaction} className="h-7 w-7 object-contain" />
                    ) : (
                      <span>🦉</span>
                    )}
                    <span className={post.myReaction ? "text-[#E8C985]" : "text-gray-300"}>
                      {post.myReaction ? reactions.find((r) => r.id === post.myReaction)?.label : "Reaction"}
                    </span>
                  </button>
                  {openReaction === post.id && (
                    <div className="absolute bottom-full left-0 z-20 mb-2 flex gap-1 rounded-2xl border border-[#C5A15E]/40 bg-[#171315] p-2 shadow-2xl">
                      {reactions.map((reaction) => (
                        <button
                          key={reaction.id}
                          title={reaction.label}
                          onClick={() => selectReaction(post, reaction.id)}
                          className="rounded-lg p-1 hover:bg-white/10"
                        >
                          <img src={`/owls/${reaction.id}.webp`} alt={reaction.label} className="h-9 w-9 object-contain" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <button
                  onClick={() => setShowComments(showComments === post.id ? null : post.id)}
                  className="rounded-lg py-2 text-sm text-gray-300 hover:bg-white/5"
                >
                  💬 Comment
                </button>
                <button
                  onClick={() => sharePost(post)}
                  className="rounded-lg py-2 text-sm text-gray-300 hover:bg-white/5"
                >
                  ↗ Share
                </button>
              </div>

              <div className="flex flex-wrap gap-2 px-4 pb-3">
                {reactions.map((reaction) =>
                  post.reactionCounts[reaction.id] > 0 ? (
                    <span key={reaction.id} className="flex items-center gap-1 rounded-full bg-black/20 px-2 py-1 text-xs text-gray-300">
                      <img src={`/owls/${reaction.id}.webp`} alt="" className="h-5 w-5 object-contain" />
                      {post.reactionCounts[reaction.id]}
                    </span>
                  ) : null
                )}
              </div>

              {showComments === post.id && (
                <div className="border-t border-white/10 bg-black/10 p-4">
                  <div className="mb-3 space-y-3">
                    {post.comments.map((comment) => (
                      <div key={comment.id} className="flex items-start justify-between gap-3 rounded-xl bg-white/5 p-3">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#E8C985]">{comment.author}</p>
                          <p className="mt-1 whitespace-pre-wrap break-words text-sm">{comment.content}</p>
                          <p className="mt-1 text-[10px] text-gray-500">{formatDate(comment.created_at)}</p>
                        </div>
                        {comment.user_id === user.id && (
                          <button onClick={() => deleteComment(comment)} className="text-xs text-red-300">
                            ဖျက်
                          </button>
                        )}
                      </div>
                    ))}
                    {post.comments.length === 0 && (
                      <p className="text-center text-xs text-gray-500">Comment မရှိသေးပါ။</p>
                    )}
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      addComment(post);
                    }}
                    className="flex gap-2"
                  >
                    <input
                      value={commentInputs[post.id] || ""}
                      onChange={(e) =>
                        setCommentInputs((old) => ({ ...old, [post.id]: e.target.value }))
                      }
                      placeholder="Comment ရေးပါ..."
                      className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#171315] px-3 py-2 text-sm outline-none focus:border-[#C5A15E]"
                    />
                    <button
                      type="submit"
                      disabled={busy === post.id}
                      className="rounded-xl bg-[#791E30] px-4 py-2 text-sm font-bold disabled:opacity-50"
                    >
                      ပို့မည်
                    </button>
                  </form>
                </div>
              )}
            </article>
          ))}
        </div>

        <footer className="mt-8 border-t border-[#C5A15E]/20 py-6 text-center text-xs text-gray-500">
          Pyinsara Social • ထွန်းအမှုန့်စုံ
        </footer>
      </div>
    </main>
  );
}
