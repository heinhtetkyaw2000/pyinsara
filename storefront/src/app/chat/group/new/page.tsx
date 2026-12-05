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

export default function NewGroupPage() {
  const router = useRouter();
  const [groupName, setGroupName] = useState("");
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<ChatUser[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  async function searchUsers(value: string) {
    setQuery(value);
    setError("");

    if (value.trim().length < 2) {
      setUsers([]);
      return;
    }

    setLoading(true);
    const { data, error } = await supabase.rpc(
      "search_chat_users",
      { search_text: value.trim() }
    );

    if (error) setError(error.message);
    else setUsers((data || []) as ChatUser[]);

    setLoading(false);
  }

  function toggleUser(id: string) {
    setSelected((old) =>
      old.includes(id)
        ? old.filter((item) => item !== id)
        : old.length < 99
          ? [...old, id]
          : old
    );
  }

  async function createGroup() {
    if (!groupName.trim()) {
      setError("Group အမည် ရေးပေးပါ။");
      return;
    }

    if (selected.length === 0) {
      setError("အဖွဲ့ဝင် အနည်းဆုံး ၁ ယောက် ရွေးပေးပါ။");
      return;
    }

    setCreating(true);
    setError("");

    const { data, error } = await supabase.rpc(
      "create_chat_group",
      {
        _group_name: groupName.trim(),
        _member_ids: selected,
      }
    );

    if (error || !data) {
      setError(error?.message || "Group ဖန်တီးမရပါ။");
      setCreating(false);
      return;
    }

    router.push(`/chat/${data}`);
  }

  return (
    <main className="min-h-screen bg-[#F7F1E8] text-[#302326]">
      <header className="sticky top-0 z-20 bg-[#861D2B] p-4 text-white">
        <div className="mx-auto flex max-w-2xl items-center gap-4">
          <Link href="/chat" className="text-2xl">←</Link>
          <h1 className="text-xl font-bold">Create Group Chat</h1>
        </div>
      </header>

      <section className="mx-auto max-w-2xl space-y-4 p-4">
        <div className="rounded-2xl bg-white p-4">
          <label className="mb-2 block text-sm font-semibold">
            Group Name
          </label>
          <input
            value={groupName}
            onChange={(e) => setGroupName(e.target.value)}
            placeholder="အဖွဲ့အမည် ရေးပါ"
            maxLength={60}
            className="w-full rounded-xl border border-[#B99558]/50 p-3 outline-none focus:border-[#861D2B]"
          />
        </div>

        <div className="rounded-2xl bg-white p-4">
          <div className="mb-3 flex items-center justify-between">
            <label className="font-semibold">Add Members</label>
            <span className="text-sm text-[#861D2B]">
              {selected.length} ယောက် ရွေးထားသည်
            </span>
          </div>

          <input
            value={query}
            onChange={(e) => searchUsers(e.target.value)}
            placeholder="အမည်ဖြင့် User ရှာပါ..."
            className="w-full rounded-xl border border-[#B99558]/50 p-3 outline-none focus:border-[#861D2B]"
          />

          {loading && (
            <p className="py-4 text-center text-sm">ရှာဖွေနေပါတယ်...</p>
          )}

          {!loading && query.trim().length >= 2 && users.length === 0 && (
            <p className="py-4 text-center text-sm text-gray-500">
              User မတွေ့ပါ။
            </p>
          )}

          <div className="mt-3 space-y-2">
            {users.map((user) => {
              const checked = selected.includes(user.id);

              return (
                <button
                  key={user.id}
                  type="button"
                  onClick={() => toggleUser(user.id)}
                  className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left ${
                    checked
                      ? "border-[#861D2B] bg-[#861D2B]/5"
                      : "border-gray-200"
                  }`}
                >
                  {user.avatar_path?.startsWith("http") ? (
                    <img
                      src={user.avatar_path}
                      alt=""
                      className="h-11 w-11 rounded-full object-cover"
                    />
                  ) : (
                    <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#861D2B] text-white">
                      {(user.full_name || "?").charAt(0)}
                    </div>
                  )}

                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">
                      {user.full_name || "Pyinsara User"}
                    </span>
                    <span className="block truncate text-xs text-gray-500">
                      {user.bio || "Pyinsara Member"}
                    </span>
                  </span>

                  <span className="font-bold text-[#861D2B]">
                    {checked ? "✓" : "+"}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {selected.length > 0 && (
          <div className="rounded-2xl bg-white p-4">
            <p className="mb-2 font-semibold">ရွေးထားသော အဖွဲ့ဝင်များ</p>
            <div className="flex flex-wrap gap-2">
              {selected.map((id) => {
                const user = users.find((item) => item.id === id);

                return (
                  <button
                    key={id}
                    onClick={() => toggleUser(id)}
                    className="rounded-full bg-[#861D2B]/10 px-3 py-2 text-sm text-[#861D2B]"
                  >
                    {user?.full_name || "Member"} ×
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {error && (
          <p className="rounded-xl bg-red-100 p-3 text-sm text-red-700">
            {error}
          </p>
        )}

        <button
          onClick={createGroup}
          disabled={creating}
          className="w-full rounded-2xl bg-[#861D2B] p-4 font-bold text-white disabled:opacity-60"
        >
          {creating ? "ဖန်တီးနေသည်..." : "＋ Create Group"}
        </button>
      </section>
    </main>
  );
}
