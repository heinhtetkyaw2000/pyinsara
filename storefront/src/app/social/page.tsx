"use client";

import { useEffect, useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase";

type Post = {
  id: string;
  user_id: string;
  content: string | null;
  media_type: string;
  media_path: string | null;
  created_at: string;
  author?: string;
  avatar?: string | null;
  media_url?: string;
  liked?: boolean;
  likes?: number;
  comments?: number;
};

const gold = "#D6B46A";

export default function SocialPage() {
  const [user, setUser] = useState<any>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [content, setContent] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [posting, setPosting] = useState(false);
  const [message, setMessage] = useState("");
  const [tab, setTab] = useState("feed");

  useEffect(() => {
    initialize();
  }, []);

  async function initialize() {
    const { data } = await supabase.auth.getUser();
    if (!data.user) {
      setLoading(false);
      return;
    }
    setUser(data.user);
    await loadPosts(data.user.id);
  }

  async function loadPosts(userId: string) {
    setLoading(true);
    const { data, error } = await supabase
      .from("social_posts")
      .select("*")
      .eq("visibility", "public")
      .order("created_at", { ascending: false });

    if (error) {
      setMessage(error.message);
      setLoading(false);
      return;
    }

    const rows = data || [];
    const ids = [...new Set(rows.map((p: any) => p.user_id))];

    const { data: profiles } = await supabase
      .from("profiles")
      .select("id,full_name,avatar_path")
      .in("id", ids);

    const { data: likes } = await supabase
      .from("social_likes")
      .select("post_id,user_id")
      .in("post_id", rows.map((p: any) => p.id));

    const { data: comments } = await supabase
      .from("social_comments")
      .select("post_id")
      .in("post_id", rows.map((p: any) => p.id));

    const mapped = await Promise.all(rows.map(async (p: any) => {
      const profile = profiles?.find((x: any) => x.id === p.user_id);
      let mediaUrl = "";
      if (p.media_path) {
        const { data: signed } = await supabase.storage
          .from("social-media")
          .createSignedUrl(p.media_path, 3600);
        mediaUrl = signed?.signedUrl || "";
      }
      return {
        ...p,
        author: profile?.full_name || "Pyinsara User",
        avatar: profile?.avatar_path || null,
        media_url: mediaUrl,
        liked: likes?.some((x: any) => x.post_id === p.id && x.user_id === userId) || false,
        likes: likes?.filter((x: any) => x.post_id === p.id).length || 0,
        comments: comments?.filter((x: any) => x.post_id === p.id).length || 0,
      };
    }));

    setPosts(mapped);
    setLoading(false);
  }

  async function createPost(e: FormEvent) {
    e.preventDefault();
    if (!user) return;
    if (!content.trim() && !file) return;
    setPosting(true);
    setMessage("");

    let mediaPath: string | null = null;
    let mediaType = "text";

    if (file) {
      const ext = file.name.split(".").pop() || "bin";
      mediaType = file.type.startsWith("image/")
        ? "image"
        : file.type.startsWith("video/")
        ? "video"
        : "audio";

      const path = `${user.id}/${crypto.randomUUID()}.${ext}`;
      const { error: uploadError } = await supabase.storage
        .from("social-media")
        .upload(path, file);

      if (uploadError) {
        setMessage(uploadError.message);
        setPosting(false);
        return;
      }
      mediaPath = path;
    }

    const { error } = await supabase.from("social_posts").insert({
      user_id: user.id,
      content: content.trim() || null,
      media_type: mediaType,
      media_path: mediaPath,
      visibility: "public",
    });

    if (error) {
      setMessage(error.message);
    } else {
      setContent("");
      setFile(null);
      await loadPosts(user.id);
    }
    setPosting(false);
  }

  async function toggleLike(post: Post) {
    if (!user) return;
    if (post.liked) {
      const { error } = await supabase.from("social_likes")
        .delete().eq("post_id", post.id).eq("user_id", user.id);
      if (error) setMessage(error.message);
    } else {
      const { error } = await supabase.from("social_likes")
        .insert({ post_id: post.id, user_id: user.id });
      if (error) setMessage(error.message);
    }
    await loadPosts(user.id);
  }

  async function deletePost(post: Post) {
    if (!user || post.user_id !== user.id) return;
    if (!window.confirm("ဒီ Post ကို ဖျက်မှာ သေချာပါသလား။")) return;
    const { error } = await supabase.from("social_posts")
      .delete().eq("id", post.id);
    if (error) setMessage(error.message);
    else await loadPosts(user.id);
  }

  async function sharePost(post: Post) {
    const url = `${window.location.origin}/social`;
    if (navigator.share) {
      await navigator.share({ title: "Pyinsara Social", text: post.content || "Pyinsara မှာ ကြည့်ပါ", url });
    } else {
      await navigator.clipboard.writeText(url);
      setMessage("Link ကို Copy ကူးပြီးပါပြီ။");
    }
    if (user) {
      await supabase.from("social_shares").upsert(
        { post_id: post.id, user_id: user.id },
        { onConflict: "post_id,user_id" }
      );
    }
  }

  if (!user && !loading) {
    return (
      <main className="min-h-screen bg-[#faf7f0] flex items-center justify-center p-6">
        <div className="bg-white rounded-3xl p-9 text-center shadow-xl max-w-md w-full border border-[#eadbb8]">
          <div className="text-5xl mb-4">✦</div>
          <h1 className="text-3xl font-black text-[#721c2c]">Pyinsara Social</h1>
          <p className="text-gray-500 mt-3">Social အသုံးပြုရန် အကောင့်ဝင်ပါ။</p>
          <a href="/login" className="block mt-6 rounded-xl bg-[#791e30] text-white py-3 font-bold">အကောင့်ဝင်ရန်</a>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#f8f6f1] text-[#30272a] pb-24">
      <header className="bg-gradient-to-br from-[#4d101f] via-[#791e30] to-[#a13b42] text-white">
        <div className="max-w-6xl mx-auto px-5 pt-9 pb-12">
          <div className="flex justify-between items-center">
            <a href="/" className="font-bold text-sm text-[#f2dca9]">← Pyinsara</a>
            <span className="text-xs tracking-[.25em] text-[#f1d89e]">COMMUNITY</span>
          </div>
          <div className="mt-9 max-w-2xl">
            <div className="text-[#e6c780] text-sm tracking-[.3em]">CONNECT · SHARE · INSPIRE</div>
            <h1 className="text-4xl sm:text-5xl font-black mt-3 leading-tight">Pyinsara <span className="text-[#edcf8c]">Social</span></h1>
            <p className="text-white/75 mt-4 text-sm sm:text-base">အတွေးအမြင်များ၊ အမှတ်တရများနှင့် စိတ်ဝင်စားဖွယ်အကြောင်းအရာများကို မျှဝေလိုက်ပါ။</p>
          </div>
          <div className="flex gap-3 mt-8 flex-wrap">
            <div className="rounded-2xl bg-white/10 border border-white/15 px-5 py-3">
              <div className="text-[#f0d18d] text-xl font-black">{posts.length}</div>
              <div className="text-xs text-white/70">Posts</div>
            </div>
            <div className="rounded-2xl bg-white/10 border border-white/15 px-5 py-3">
              <div className="text-[#f0d18d] text-xl font-black">✦</div>
              <div className="text-xs text-white/70">Our Community</div>
            </div>
          </div>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 -mt-5">
        <nav className="bg-white rounded-2xl shadow-lg border border-[#eee5d6] p-2 flex gap-2">
          <button onClick={() => setTab("feed")} className={`flex-1 rounded-xl py-3 text-sm font-bold ${tab === "feed" ? "bg-[#791e30] text-white" : "text-gray-500 hover:bg-[#faf5ed]"}`}>◎ Feed</button>
          <button onClick={() => setTab("profile")} className={`flex-1 rounded-xl py-3 text-sm font-bold ${tab === "profile" ? "bg-[#791e30] text-white" : "text-gray-500 hover:bg-[#faf5ed]"}`}>♙ My Profile</button>
        </nav>

        {message && <div className="mt-4 rounded-xl bg-amber-50 border border-amber-200 p-3 text-sm text-amber-900">{message}</div>}

        {tab === "feed" ? (
          <div className="grid lg:grid-cols-[minmax(0,1fr)_300px] gap-6 mt-6">
            <section className="space-y-5">
              <form onSubmit={createPost} className="bg-white rounded-3xl border border-[#eee5d6] shadow-sm p-5 sm:p-6">
                <div className="flex items-center gap-3 mb-5">
                  <div className="w-12 h-12 rounded-2xl bg-[#791e30] text-[#f0d18d] flex items-center justify-center text-2xl">✦</div>
                  <div>
                    <h2 className="font-black text-lg">မျှဝေလိုက်ပါ</h2>
                    <p className="text-xs text-gray-400">သင့်ရဲ့ အတွေးအမြင်ကို Community နဲ့ မျှဝေပါ</p>
                  </div>
                </div>
                <textarea value={content} onChange={e => setContent(e.target.value)} placeholder="ဒီနေ့ ဘာတွေမျှဝေချင်ပါသလဲ..." rows={4} className="w-full resize-none rounded-2xl bg-[#faf8f4] border border-[#eee7dc] p-4 outline-none focus:border-[#b68c4b] text-sm" />
                {file && <div className="mt-3 text-sm text-[#791e30]">📎 {file.name}</div>}
                <div className="flex flex-wrap items-center justify-between gap-3 mt-4">
                  <label className="cursor-pointer rounded-xl bg-[#faf5ed] text-[#791e30] px-4 py-2.5 text-sm font-bold hover:bg-[#f2e8d8]">＋ ဓာတ်ပုံ / ဗီဒီယို / အသံ<input type="file" accept="image/*,video/mp4,video/webm,audio/*" className="hidden" onChange={e => setFile(e.target.files?.[0] || null)} /></label>
                  <button disabled={posting || (!content.trim() && !file)} className="rounded-xl bg-gradient-to-r from-[#711b2d] to-[#a13b42] text-white px-7 py-3 font-bold text-sm shadow-md disabled:opacity-50">{posting ? "တင်နေသည်..." : "Post တင်မည်  →"}</button>
                </div>
              </form>

              {loading ? <div className="text-center py-16 text-gray-400">Loading Community...</div> : posts.length === 0 ? (
                <div className="bg-white rounded-3xl p-12 text-center border border-[#eee5d6]">
                  <div className="text-5xl text-[#c6a66a]">✧</div>
                  <h3 className="font-black text-xl mt-4 text-[#791e30]">ပထမဆုံး Post ကို မျှဝေလိုက်ပါ</h3>
                  <p className="text-gray-400 text-sm mt-2">သင့်ရဲ့ Community ကို စတင်တည်ဆောက်လိုက်ပါ။</p>
                </div>
              ) : posts.map(post => (
                <article key={post.id} className="bg-white rounded-3xl border border-[#eee5d6] shadow-sm overflow-hidden">
                  <div className="p-5 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-2xl bg-[#791e30] text-[#f0d18d] flex items-center justify-center font-black">{post.author?.slice(0,1).toUpperCase()}</div>
                      <div>
                        <div className="font-bold text-sm">{post.author}</div>
                        <div className="text-xs text-gray-400">{new Date(post.created_at).toLocaleString()}</div>
                      </div>
                    </div>
                    {post.user_id === user?.id && <button onClick={() => deletePost(post)} className="text-xs text-gray-400 hover:text-red-600">ဖျက်ရန်</button>}
                  </div>
                  {post.content && <p className="px-5 pb-5 text-sm leading-7 whitespace-pre-wrap">{post.content}</p>}
                  {post.media_url && post.media_type === "image" && <img src={post.media_url} alt="Post media" className="w-full max-h-[560px] object-contain bg-[#f8f6f1]" />}
                  {post.media_url && post.media_type === "video" && <video src={post.media_url} controls className="w-full max-h-[560px] bg-black" />}
                  {post.media_url && post.media_type === "audio" && <div className="px-5 pb-5"><audio src={post.media_url} controls className="w-full" /></div>}
                  <div className="px-5 py-4 border-t border-[#f1ece4] flex items-center justify-between">
                    <div className="flex gap-5">
                      <button onClick={() => toggleLike(post)} className={`text-sm font-bold ${post.liked ? "text-[#b52d46]" : "text-gray-500"}`}>{post.liked ? "♥" : "♡"} {post.likes}</button>
                      <span className="text-sm text-gray-400">▢ {post.comments} Comments</span>
                    </div>
                    <button onClick={() => sharePost(post)} className="text-sm font-bold text-[#8a6738]">↗ Share</button>
                  </div>
                </article>
              ))}
            </section>

            <aside className="space-y-5">
              <div className="bg-white rounded-3xl p-6 border border-[#eee5d6] shadow-sm">
                <div className="text-[#c29c5b] text-2xl">✦</div>
                <h3 className="font-black text-[#791e30] mt-2">Welcome to Pyinsara</h3>
                <p className="text-gray-500 text-sm leading-6 mt-2">မျှဝေခြင်း၊ ချိတ်ဆက်ခြင်းနှင့် အတူတကွ တိုးတက်ခြင်းတို့အတွက် နေရာတစ်ခု။</p>
              </div>
              <div className="bg-gradient-to-br from-[#711b2d] to-[#9b3540] rounded-3xl p-6 text-white">
                <div className="text-[#edcf8c] text-xs tracking-widest">COMMUNITY VALUES</div>
                <h3 className="font-black text-xl mt-3">အတူတကွ ပိုမိုကောင်းမွန်သော အသိုင်းအဝိုင်း</h3>
                <p className="text-white/70 text-sm mt-3 leading-6">လေးစားမှု၊ မေတ္တာနှင့် အပြုသဘောဆောင်သော မျှဝေမှုများဖြင့် ချိတ်ဆက်ကြပါစို့။</p>
              </div>
            </aside>
          </div>
        ) : (
          <section className="max-w-2xl mx-auto mt-7 bg-white rounded-3xl border border-[#eee5d6] p-7 shadow-sm">
            <div className="w-20 h-20 rounded-3xl bg-[#791e30] text-[#f0d18d] text-3xl flex items-center justify-center mx-auto">♙</div>
            <h2 className="text-center text-2xl font-black text-[#791e30] mt-4">My Profile</h2>
            <p className="text-center text-gray-400 text-sm mt-2">{user?.email}</p>
            <div className="grid grid-cols-2 gap-3 mt-7">
              <div className="rounded-2xl bg-[#faf6ef] p-4 text-center"><div className="text-2xl font-black text-[#791e30]">{posts.filter(p => p.user_id === user?.id).length}</div><div className="text-xs text-gray-500 mt-1">My Posts</div></div>
              <div className="rounded-2xl bg-[#faf6ef] p-4 text-center"><div className="text-2xl font-black text-[#791e30]">{posts.filter(p => p.user_id === user?.id).reduce((n,p) => n + (p.likes || 0),0)}</div><div className="text-xs text-gray-500 mt-1">Likes Received</div></div>
            </div>
            <button onClick={() => setTab("feed")} className="w-full mt-6 rounded-xl bg-[#791e30] text-white py-3 font-bold">Feed သို့ ပြန်သွားရန်</button>
          </section>
        )}
      </div>
    </main>
  );
}
