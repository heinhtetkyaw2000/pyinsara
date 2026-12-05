"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

export default function CreateChannelPage() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [username, setUsername] = useState("");
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState<"public" | "private">("public");
  const [avatar, setAvatar] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);

  const cleanUsername = username
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "");

  async function createChannel(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (!title.trim() || cleanUsername.length < 3) {
      alert("Channel Name နှင့် Username အနည်းဆုံး ၃ လုံး ဖြည့်ပါ။");
      return;
    }

    setLoading(true);

    const { data: auth } = await supabase.auth.getUser();
    const user = auth.user;

    if (!user) {
      alert("Channel ဖန်တီးရန် Login ဝင်ပါ။");
      router.push("/login");
      setLoading(false);
      return;
    }

    const { data: channel, error } = await supabase
      .from("channels")
      .insert({
        owner_id: user.id,
        title: title.trim(),
        username: cleanUsername,
        description: description.trim(),
        visibility,
      })
      .select()
      .single();

    if (error || !channel) {
      alert(error?.message || "Channel ဖန်တီးမရပါ။");
      setLoading(false);
      return;
    }

    if (avatar) {
      const extension = avatar.name.split(".").pop()?.toLowerCase() || "jpg";
      const path = `${channel.id}/${user.id}/avatar-${Date.now()}.${extension}`;

      const { error: uploadError } = await supabase.storage
        .from("channel-media")
        .upload(path, avatar, { upsert: true });

      if (uploadError) {
        alert("Channel ဖန်တီးပြီးပါပြီ။ Profile ပုံ Upload မအောင်မြင်ပါ။ " + uploadError.message);
      } else {
        const { error: updateError } = await supabase
          .from("channels")
          .update({ avatar_path: path })
          .eq("id", channel.id)
          .eq("owner_id", user.id);

        if (updateError) {
          alert("Profile ပုံ သိမ်းဆည်းမှု မအောင်မြင်ပါ။ " + updateError.message);
        }
      }
    }

    router.push(`/channels/${channel.id}`);
    router.refresh();
    setLoading(false);
  }

  return (
    <main className="min-h-screen bg-[#171316] px-4 py-8 text-white">
      <div className="mx-auto max-w-xl">
        <Link href="/channels" className="text-sm text-[#D8B56D]">
          ← Channels
        </Link>

        <h1 className="mt-5 text-2xl font-black text-[#D8B56D]">
          Create Channel
        </h1>
        <p className="mt-2 text-sm text-white/50">
          ကိုယ်ပိုင် Pyinsara Channel တစ်ခု ဖန်တီးပါ။
        </p>

        <form onSubmit={createChannel} className="mt-7 space-y-5">
          <div>
            <label className="mb-2 block text-sm">Channel Name</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={80}
              required
              placeholder="ဥပမာ - Pyinsara News"
              className="w-full rounded-xl border border-white/10 bg-white/5 p-3 outline-none focus:border-[#B99558]"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm">Username</label>
            <div className="flex w-full min-w-0 items-center overflow-hidden rounded-xl border border-white/10 bg-white/5 px-3">
              <span className="text-[#D8B56D]">@</span>
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                maxLength={30}
                required
                placeholder="pyinsara_news"
                className="min-w-0 flex-1 bg-transparent p-3 outline-none"
              />
            </div>
            <p className="mt-1 text-xs text-white/40">
              အင်္ဂလိပ်စာလုံး၊ နံပါတ်နှင့် underscore သာ အသုံးပြုပါ။
            </p>
          </div>

          <div>
            <label className="mb-2 block text-sm">Description</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={500}
              rows={4}
              placeholder="Channel အကြောင်း ရေးပါ..."
              className="w-full rounded-xl border border-white/10 bg-white/5 p-3 outline-none focus:border-[#B99558]"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm">Channel Profile ပုံ</label>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => setAvatar(e.target.files?.[0] || null)}
              className="w-full text-sm text-white/70"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm">Channel အမျိုးအစား</label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setVisibility("public")}
                className={`rounded-xl border p-3 text-sm ${visibility === "public" ? "border-[#D8B56D] bg-[#861D2B]" : "border-white/10 bg-white/5"}`}
              >
                🌐 Public
                <span className="mt-1 block text-xs opacity-70">လူတိုင်း ရှာဖွေဝင်နိုင်</span>
              </button>
              <button
                type="button"
                onClick={() => setVisibility("private")}
                className={`rounded-xl border p-3 text-sm ${visibility === "private" ? "border-[#D8B56D] bg-[#861D2B]" : "border-white/10 bg-white/5"}`}
              >
                🔒 Private
                <span className="mt-1 block text-xs opacity-70">ဖိတ်ကြားထားသူများသာ</span>
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-[#861D2B] p-4 font-bold text-white disabled:opacity-50"
          >
            {loading ? "ဖန်တီးနေသည်..." : "＋ Create Channel"}
          </button>
        </form>
      </div>
    </main>
  );
}
