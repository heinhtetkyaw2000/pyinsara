"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type ChatRoom = {
  id: string;
  name: string | null;
  room_type: string;
  updated_at: string;
};

export default function ChatPage() {
  const router = useRouter();
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadChats() {
      setLoading(true);
      setError("");

      const { data: authData, error: authError } =
        await supabase.auth.getUser();

      if (authError || !authData.user) {
        router.replace("/login");
        return;
      }

      const { data: memberships, error: memberError } = await supabase
        .from("chat_room_members")
        .select("room_id")
        .eq("user_id", authData.user.id);

      if (memberError) {
        if (active) {
          setError(memberError.message);
          setLoading(false);
        }
        return;
      }

      const roomIds = (memberships || []).map((item) => item.room_id);

      if (roomIds.length === 0) {
        if (active) {
          setRooms([]);
          setLoading(false);
        }
        return;
      }

      const { data, error: roomError } = await supabase
        .from("chat_rooms")
        .select("id,name,room_type,updated_at")
        .in("id", roomIds)
        .order("updated_at", { ascending: false });

      if (active) {
        if (roomError) {
          setError(roomError.message);
        } else {
          setRooms((data || []) as ChatRoom[]);
        }
        setLoading(false);
      }
    }

    loadChats();

    return () => {
      active = false;
    };
  }, [router]);

  const filteredRooms = rooms.filter((room) =>
    (room.name || "Private Chat")
      .toLowerCase()
      .includes(search.toLowerCase())
  );

  return (
    <main className="min-h-screen bg-[#F7F1E8] pb-28 text-[#302326]">
      <header className="sticky top-0 z-20 border-b border-[#B99558] bg-[#302326] px-4 py-5 text-white shadow-lg">
        <div className="mx-auto max-w-2xl">
          <Link href="/community" className="text-xs text-[#D8C9C0]">
            ‹ Community သို့ပြန်ရန်
          </Link>

          <h1 className="mt-2 text-2xl font-extrabold text-[#E2C17D]">
            Pyinsara Chat
          </h1>

          <p className="mt-1 text-xs text-[#D8C9C0]">
            ကိုယ်ပိုင် Chat နှင့် Group Chat
          </p>

          
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/chat/new"
              className="rounded-full bg-[#E2C17D] px-4 py-2 text-sm font-bold text-[#302326]">
              ＋ New Chat
            </Link>
            <Link href="/chat/group/new"
              className="rounded-full border border-[#E2C17D] px-4 py-2 text-sm font-bold text-[#E2C17D]">
              ＋ Create Group
            </Link>
          </div>

<input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Chat ရှာရန်..."
            className="mt-4 w-full rounded-full border border-[#B99558] bg-[#F7F1E8] px-4 py-3 text-sm text-[#302326] outline-none"
          />
        </div>
      </header>

      <section className="mx-auto max-w-2xl px-4 pt-5">
        <h2 className="mb-4 font-bold text-[#861D2B]">
          Messages
        </h2>

        {loading && (
          <p className="py-10 text-center text-sm text-[#927F70]">
            Chat များ ဖတ်နေသည်...
          </p>
        )}

        {!loading && error && (
          <div className="rounded-xl border border-red-200 bg-white p-4 text-sm text-red-700">
            Chat ဖတ်မရပါ။ {error}
          </div>
        )}

        {!loading && !error && filteredRooms.length === 0 && (
          <div className="rounded-2xl border border-[#E2D5C5] bg-white p-8 text-center shadow-sm">
            <div className="text-4xl">💬</div>
            <p className="mt-3 font-bold text-[#861D2B]">
              Chat အခန်း မရှိသေးပါ
            </p>
            <p className="mt-2 text-xs text-[#927F70]">
              Chat အသစ် သို့မဟုတ် Group ဖန်တီးပြီးနောက် ဒီနေရာမှာ ပေါ်လာပါမယ်။
            </p>
          </div>
        )}

        {!loading && !error && filteredRooms.length > 0 && (
          <div className="overflow-hidden rounded-2xl border border-[#E2D5C5] bg-white shadow-sm">
            {filteredRooms.map((room, index) => (
              <Link
                key={room.id}
                href={`/chat/${room.id}`}
                className={`flex items-center gap-3 px-4 py-4 hover:bg-[#FBF6EF] ${
                  index !== filteredRooms.length - 1
                    ? "border-b border-[#F0E8DE]"
                    : ""
                }`}
              >
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-2 border-[#B99558] bg-[#861D2B] text-2xl text-white">
                  {room.room_type === "group" ? "👥" : "💬"}
                </div>

                <div className="min-w-0 flex-1">
                  <h3 className="truncate font-bold text-[#302326]">
                    {room.name || "Private Chat"}
                  </h3>
                  <p className="mt-1 text-xs text-[#927F70]">
                    {room.room_type === "group"
                      ? "Group Chat"
                      : room.room_type === "community"
                      ? "Community"
                      : "Private Chat"}
                  </p>
                </div>

                <span className="text-xl text-[#B99558]">›</span>
              </Link>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
