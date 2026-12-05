"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

type ChatUser = {
  id: string;
  full_name: string | null;
  avatar_path: string | null;
  bio: string | null;
};

export default function NewChatPage() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<ChatUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function searchUsers(value: string) {
    setQuery(value);
    setError("");
    setUsers([]);

    if (value.trim().length < 2) return;

    setLoading(true);

    const { data, error } = await supabase.rpc(
      "search_chat_users",
      { search_text: value.trim() }
    );

    if (error) {
      setError(error.message);
    } else {
      setUsers((data || []) as ChatUser[]);
    }

    setLoading(false);
  }

  async function openChat(user: ChatUser) {
    setOpeningId(user.id);
    setError("");

    const { data, error } = await supabase.rpc(
      "start_private_chat",
      { _other_user_id: user.id }
    );

    if (error || !data) {
      setError(error?.message || "Chat ဖွင့်မရပါ။");
      setOpeningId(null);
      return;
    }

    router.push(`/chat/${data}`);
  }

  return (
    <main className="min-h-screen bg-[#F7F1E8] text-[#302326]">
      <header className="sticky top-0 z-10 border-b border-[#B99558]/30 bg-[#861D2B] p-4 text-white">
        <div className="mx-auto flex max-w-2xl items-center gap-4">
          <Link href="/chat" className="text-2xl">←</Link>
          <h1 className="text-lg font-bold">New Private Chat</h1>
        </div>
      </header>

      <section className="mx-auto max-w-2xl p-4">
        <input
          value={query}
          onChange={(e) => searchUsers(e.target.value)}
          placeholder="အမည်ဖြင့် ရှာပါ..."
          className="w-full rounded-2xl border border-[#B99558]/50 bg-white p-4 outline-none focus:border-[#861D2B]"
        />

        <p className="mt-3 text-sm text-[#76666A]">
          User အမည် အနည်းဆုံး ၂ လုံး ရိုက်ထည့်ပါ။
        </p>

        {loading && (
          <p className="py-6 text-center">ရှာဖွေနေပါတယ်...</p>
        )}

        {error && (
          <p className="mt-4 rounded-xl bg-red-100 p-3 text-sm text-red-700">
            {error}
          </p>
        )}

        {!loading && query.trim().length >= 2 && users.length === 0 && !error && (
          <p className="py-8 text-center text-[#76666A]">
            User မတွေ့ပါ။
          </p>
        )}

        <div className="mt-4 space-y-2">
          {users.map((user) => (
            <button
              key={user.id}
              onClick={() => openChat(user)}
              disabled={openingId !== null}
              className="flex w-full items-center gap-3 rounded-2xl border border-[#B99558]/30 bg-white p-4 text-left disabled:opacity-60"
            >
              {user.avatar_path?.startsWith("http") ? (
                <img
                  src={user.avatar_path}
                  alt=""
                  className="h-12 w-12 rounded-full object-cover"
                />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#861D2B] text-xl text-white">
                  {(user.full_name || "?").charAt(0)}
                </div>
              )}

              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {user.full_name || "Pyinsara User"}
                </p>
                <p className="truncate text-sm text-[#76666A]">
                  {user.bio || "Pyinsara Member"}
                </p>
              </div>

              <span className="text-sm font-semibold text-[#861D2B]">
                {openingId === user.id ? "ဖွင့်နေသည်..." : "Chat →"}
              </span>
            </button>
          ))}
        </div>
      </section>
    </main>
  );
}
