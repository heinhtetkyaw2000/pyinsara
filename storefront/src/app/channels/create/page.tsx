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
  const [visibility, setVisibility] = useState("public");
  const [avatar, setAvatar] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  function cleanUsername(value: string) {
    return value.toLowerCase().replace(/[^a-z0-9_]/g, "");
  }

  async function createChannel() {
    setError("");

    if (!title.trim() || !username.trim()) {
      setError("Channel အမည်နှင့် Username ဖြည့်ပါ။");
      return;
    }

    setLoading(true);

    try {
      const { data: { user } } = await supabase.auth.getUser();

      if (!user) {
        router.push("/login");
        return;
      }

      const { data, error } = await supabase
        .from("channels")
        .insert({
          title: title.trim(),
          username: cleanUsername(username),
          description: description.trim(),
          visibility,
          owner_id: user.id,
        })
        .select("id")
        .single();

      if (error) throw error;

      if (avatar) {
        const ext = avatar.name.split(".").pop() || "jpg";
        const path = `${data.id}/avatar-${Date.now()}.${ext}`;

        const { error: uploadError } = await supabase.storage
          .from("channel-media")
          .upload(path, avatar);

        if (uploadError) throw uploadError;

        const { error: updateError } = await supabase
          .from("channels")
          .update({ avatar_path: path })
          .eq("id", data.id);

        if (updateError) throw updateError;
      }

      router.push(`/channels/${data.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "ဖန်တီး၍မရပါ။");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#171316] p-4 text-[#F7F1E8]">
      <div className="mx-auto max-w-xl">
        <Link href="/community"
          className="text-sm text-[#E2C17D]">
          ← Community
        </Link>

        <h1 className="my-6 text-2xl font-bold text-[#E2C17D]">
          📺 Channel ဖန်တီးမည်
        </h1>

        <div className="space-y-4">
          <input value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Channel အမည်"
            className="w-full rounded-xl bg-white/10 p-4 text-white" />

          <input value={username}
            onChange={(e) => setUsername(cleanUsername(e.target.value))}
            placeholder="Username (ဥပမာ pyinsara)"
            className="w-full rounded-xl bg-white/10 p-4 text-white" />

          <textarea value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Channel အကြောင်း"
            className="w-full rounded-xl bg-white/10 p-4 text-white" />

          <select value={visibility}
            onChange={(e) => setVisibility(e.target.value)}
            className="w-full rounded-xl bg-[#302326] p-4 text-white">
            <option value="public">Public Channel</option>
            <option value="private">Private Channel</option>
          </select>

          <label className="block rounded-xl border border-[#B99558]/40 p-4">
            <span className="mb-2 block text-sm text-[#E2C17D]">
              Channel Profile ပုံ
            </span>
            <input type="file" accept="image/*"
              onChange={(e) => setAvatar(e.target.files?.[0] || null)} />
          </label>

          {error && <p className="text-sm text-red-400">{error}</p>}

          <button onClick={createChannel} disabled={loading}
            className="w-full rounded-xl bg-[#791E30] p-4 font-bold text-white disabled:opacity-50">
            {loading ? "ဖန်တီးနေပါသည်..." : "Channel ဖန်တီးမည်"}
          </button>
        </div>
      </div>
    </main>
  );
}
