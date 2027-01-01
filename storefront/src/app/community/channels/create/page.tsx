"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export default function CreateChannelPage() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [username, setUsername] = useState("");
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState<"public" | "private">("public");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const cleanUsername = Array.from(
    username
      .normalize("NFC")
      .trim()
      .replace(/\s+/g, "_")
      .toLowerCase()
      .replace(/[^\p{Script=Myanmar}\p{M}a-z0-9_]/gu, "")
  ).slice(0, 32).join("");

  async function createChannel(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    const cleanTitle = title.trim();

    if (!cleanTitle) {
      setError("ချန်နယ် အမည် ထည့်ပါ။");
      return;
    }

    if (cleanUsername.length < 3) {
      setError("အသုံးပြုသူအမည် ကို မြန်မာစာ၊ အင်္ဂလိပ်စာ၊ ဂဏန်း၊ _ ဖြင့် အနည်းဆုံး ၃ လုံး ထည့်ပါ။");
      return;
    }

    setSaving(true);

    const { data: auth, error: authError } = await supabase.auth.getUser();

    if (authError || !auth.user) {
      setError("အကောင့်ဝင်ပြီးမှ ချန်နယ် ဖန်တီးနိုင်ပါသည်။");
      setSaving(false);
      return;
    }

    const { data, error: createError } = await supabase
      .from("py_community_channels")
      .insert({
        title: cleanTitle,
        username: cleanUsername,
        description: description.trim() || null,
        visibility,
        owner_id: auth.user.id,
        is_active: true,
      })
      .select("id")
      .single();

    if (createError || !data) {
      setError(
        createError?.code === "23505"
          ? "ဒီ အသုံးပြုသူအမည် ကို အသုံးပြုပြီးသားပါ။ အခြား အသုံးပြုသူအမည် ရွေးပါ။"
          : createError?.message || "ချန်နယ် ဖန်တီးမရပါ။"
      );
      setSaving(false);
      return;
    }

    router.replace(`/community/channels/${data.id}`);
    router.refresh();
  }

  return (
    <main className="min-h-screen bg-[#fffaf5] px-4 pb-10 text-[#302326]">
      <header className="mx-auto flex max-w-xl items-center gap-3 py-5">
        <Link
          href="/community/channels"
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#eadcc5] bg-white text-xl"
        >
          ←
        </Link>
        <div>
          <h1 className="text-lg font-black text-[#791e30]">
            ချန်နယ်အသစ်
          </h1>
        </div>
      </header>

      <form
        onSubmit={createChannel}
        className="mx-auto max-w-xl space-y-5 rounded-3xl border border-[#eadcc5] bg-white p-5 shadow-sm"
      >
        <div className="text-center">
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-3xl bg-[#f5eadb] text-4xl">
            📢
          </div>
        </div>

        <div>
          <label className="mb-2 block text-sm font-bold text-[#791e30]">
            ချန်နယ်အမည် *
          </label>
          <input
            required
            maxLength={100}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="ဥပမာ - ပဉ္စရာ ဆက်သွယ်ရေး"
            className="w-full rounded-xl border border-[#eadcc5] bg-[#fffaf5] px-4 py-3 text-sm outline-none focus:border-[#b99558]"
          />
        </div>

        <div>
          <label className="mb-2 block text-sm font-bold text-[#791e30]">
            အသုံးပြုသူအမည် *
          </label>
          <div className="flex items-center overflow-hidden rounded-xl border border-[#eadcc5] bg-[#fffaf5] focus-within:border-[#b99558]">
            <span className="pl-4 text-sm text-[#b99558]">@</span>
            <input
              required
              maxLength={64}
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="ပဉ္စရာ_ချန်နယ်"
              className="min-w-0 flex-1 bg-transparent px-2 py-3 text-sm outline-none"
            />
          </div>
          <p className="mt-1 text-[11px] text-[#927f70]">
            အသုံးပြုမည့် Username: @{cleanUsername || "username"}
          </p>
        </div>

        <div>
          <label className="mb-2 block text-sm font-bold text-[#791e30]">
            အကြောင်းအရာ
          </label>
          <textarea
            rows={4}
            maxLength={1000}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="ဒီ ချန်နယ် အကြောင်း အနည်းငယ် ရေးပါ..."
            className="w-full resize-none rounded-xl border border-[#eadcc5] bg-[#fffaf5] px-4 py-3 text-sm outline-none focus:border-[#b99558]"
          />
        </div>

        <div>
          <label className="mb-2 block text-sm font-bold text-[#791e30]">
            Privacy
          </label>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setVisibility("public")}
              className={`rounded-xl border p-3 text-left ${
                visibility === "public"
                  ? "border-[#791e30] bg-[#791e30] text-[#f1d493]"
                  : "border-[#eadcc5] bg-white text-[#927f70]"
              }`}
            >
              <span className="block text-xl">🌐</span>
              <span className="mt-1 block text-sm font-bold">အများသုံး</span>
              <span className="mt-1 block text-[10px]">
                လူတိုင်း ရှာဖွေ စာရင်းသွင်းရန် လုပ်နိုင်
              </span>
            </button>

            <button
              type="button"
              onClick={() => setVisibility("private")}
              className={`rounded-xl border p-3 text-left ${
                visibility === "private"
                  ? "border-[#791e30] bg-[#791e30] text-[#f1d493]"
                  : "border-[#eadcc5] bg-white text-[#927f70]"
              }`}
            >
              <span className="block text-xl">🔒</span>
              <span className="mt-1 block text-sm font-bold">သီးသန့်</span>
              <span className="mt-1 block text-[10px]">
                ခွင့်ပြုထားသူများသာ ဝင်နိုင်
              </span>
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="w-full rounded-xl bg-[#791e30] py-3.5 text-sm font-black text-[#f1d493] shadow-md disabled:opacity-50"
        >
          {saving ? "ဖန်တီးနေသည်..." : "＋ ချန်နယ်ဖန်တီးရန်"}
        </button>
      </form>
    </main>
  );
}
