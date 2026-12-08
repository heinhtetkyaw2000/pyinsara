"use client";

import { useEffect, useState } from "react";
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
  const [preview, setPreview] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!avatar) {
      setPreview("");
      return;
    }

    const url = URL.createObjectURL(avatar);
    setPreview(url);

    return () => URL.revokeObjectURL(url);
  }, [avatar]);

  function cleanUsername(value: string) {
    return value.toLowerCase().replace(/[^a-z0-9_]/g, "");
  }

  function selectAvatar(file: File | null) {
    setError("");

    if (!file) {
      setAvatar(null);
      return;
    }

    if (!file.type.startsWith("image/")) {
      setError("Image ဖိုင်သာ ရွေးချယ်နိုင်ပါသည်။");
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setError("Profile ပုံသည် 10MB ထက် မကြီးရပါ။");
      return;
    }

    setAvatar(file);
  }

  async function createChannel() {
    setError("");

    const cleanName = cleanUsername(username);

    if (!title.trim() || !cleanName) {
      setError("Channel အမည်နှင့် Username ဖြည့်ပါ။");
      return;
    }

    setLoading(true);

    let createdChannelId = "";
    let uploadedPath = "";

    try {
      const { data: authData, error: authError } =
        await supabase.auth.getUser();

      if (authError) throw authError;

      const user = authData.user;

      if (!user) {
        router.push("/login");
        return;
      }

      const { data, error: createError } = await supabase
        .from("channels")
        .insert({
          title: title.trim(),
          username: cleanName,
          description: description.trim(),
          visibility,
          owner_id: user.id,
        })
        .select("id")
        .single();

      if (createError) throw createError;

      createdChannelId = data.id;

      if (avatar) {
        const ext = avatar.name.split(".").pop()?.toLowerCase() || "jpg";
        uploadedPath =
          `${data.id}/avatar-${crypto.randomUUID()}.${ext}`;

        const { error: uploadError } = await supabase.storage
          .from("channel-media")
          .upload(uploadedPath, avatar, {
            contentType: avatar.type,
            cacheControl: "3600",
            upsert: false,
          });

        if (uploadError) throw uploadError;

        const { error: updateError } = await supabase
          .from("channels")
          .update({ avatar_path: uploadedPath })
          .eq("id", data.id)
          .eq("owner_id", user.id);

        if (updateError) throw updateError;
      }

      router.push(`/channels/${data.id}`);
    } catch (err) {
      console.error("Create channel error:", err);

      if (uploadedPath) {
        await supabase.storage
          .from("channel-media")
          .remove([uploadedPath]);
      }

      if (createdChannelId) {
        await supabase
          .from("channels")
          .delete()
          .eq("id", createdChannelId);
      }

      setError(err instanceof Error ? err.message : "ဖန်တီး၍မရပါ။");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#171316] p-4 text-[#F7F1E8]">
      <div className="mx-auto max-w-xl">
        <Link
          href="/community"
          className="text-sm text-[#E2C17D]"
        >
          ← Community
        </Link>

        <h1 className="my-6 text-2xl font-bold text-[#E2C17D]">
          📺 Channel ဖန်တီးမည်
        </h1>

        <div className="space-y-4">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Channel အမည်"
            maxLength={100}
            className="w-full rounded-xl bg-white/10 p-4 text-white"
          />

          <input
            value={username}
            onChange={(e) => setUsername(cleanUsername(e.target.value))}
            placeholder="Username (ဥပမာ pyinsara)"
            maxLength={30}
            className="w-full rounded-xl bg-white/10 p-4 text-white"
          />

          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Channel အကြောင်း"
            maxLength={2000}
            rows={4}
            className="w-full rounded-xl bg-white/10 p-4 text-white"
          />

          <select
            value={visibility}
            onChange={(e) => setVisibility(e.target.value)}
            className="w-full rounded-xl bg-[#302326] p-4 text-white"
          >
            <option value="public">Public Channel</option>
            <option value="private">Private Channel</option>
          </select>

          <div className="rounded-xl border border-[#B99558]/40 p-4">
            <p className="mb-3 text-sm text-[#E2C17D]">
              Channel Profile ပုံ
            </p>

            {preview && (
              <div className="mb-4 flex justify-center">
                <img
                  src={preview}
                  alt="Channel profile preview"
                  className="h-32 w-32 rounded-full border-2 border-[#B99558] object-cover"
                />
              </div>
            )}

            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={(e) => selectAvatar(e.target.files?.[0] || null)}
              className="w-full text-sm"
            />

            {avatar && (
              <button
                type="button"
                onClick={() => setAvatar(null)}
                className="mt-3 text-sm text-red-300"
              >
                ပုံဖယ်မည်
              </button>
            )}

            <p className="mt-2 text-xs text-white/40">
              JPG, PNG, WebP, GIF · အများဆုံး 10MB
            </p>
          </div>

          {error && (
            <p className="break-words text-sm text-red-400">{error}</p>
          )}

          <button
            onClick={createChannel}
            disabled={loading}
            className="w-full rounded-xl bg-[#791E30] p-4 font-bold text-white disabled:opacity-50"
          >
            {loading ? "ဖန်တီးနေပါသည်..." : "Channel ဖန်တီးမည်"}
          </button>
        </div>
      </div>
    </main>
  );
}
