"use client";

import OwlLoader from "@/components/owl-loader";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Profile = {
  id: string;
  full_name: string | null;
  username: string | null;
  customer_code: string | null;
};

export default function NewChatPage() {
  const router = useRouter();
  const scannerRef = useRef<any>(null);

  const [userId, setUserId] = useState("");
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [phoneMatches, setPhoneMatches] = useState<Profile[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState("");
  const [error, setError] = useState("");
  const [qrOpen, setQrOpen] = useState(false);

  useEffect(() => {
    async function loadUsers() {
      const { data: auth, error: authError } =
        await supabase.auth.getUser();

      if (authError || !auth.user) {
        window.location.href = "/login";
        return;
      }

      setUserId(auth.user.id);

      const { data, error } = await supabase
        .from("profiles")
        .select("id,full_name,username,customer_code")
        .neq("id", auth.user.id)
        .order("full_name", { ascending: true })
        .limit(500);

      if (error) {
        setError("အသုံးပြုသူများ ရယူမရပါ။ " + error.message);
      } else {
        setProfiles((data || []) as Profile[]);
      }

      setLoading(false);
    }

    loadUsers();
  }, []);

  // Search phone numbers on the server without downloading phone numbers.
  useEffect(() => {
    const keyword = search.trim();
    const isPhoneSearch =
      /^[+0-9၀-၉()\\-\\s]+$/.test(keyword) &&
      keyword.replace(/[^0-9၀-၉]/g, "").length >= 3;

    if (!isPhoneSearch || !userId) {
      setPhoneMatches([]);
      return;
    }

    let cancelled = false;

    const timer = window.setTimeout(async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id,full_name,username,customer_code")
        .neq("id", userId)
        .ilike("phone", `%${keyword}%`)
        .limit(100);

      if (cancelled) return;

      setPhoneMatches(
        error ? [] : ((data || []) as Profile[])
      );
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [search, userId]);

  async function startChat(otherUserId: string) {
    if (!userId || savingId || otherUserId === userId) return;

    setSavingId(otherUserId);
    setError("");

    try {
      const { data: myMembers, error: myError } = await supabase
        .from("py_community_members")
        .select("room_id")
        .eq("user_id", userId);

      if (myError) throw myError;

      const roomIds = (myMembers || []).map((m) => m.room_id);

      if (roomIds.length > 0) {
        const { data: existingRooms, error: roomError } =
          await supabase
            .from("py_community_rooms")
            .select("id")
            .in("id", roomIds)
            .eq("room_type", "direct")
            .eq("is_active", true);

        if (roomError) throw roomError;

        const directIds = (existingRooms || []).map((r) => r.id);

        if (directIds.length > 0) {
          const { data: otherMembers, error: otherError } =
            await supabase
              .from("py_community_members")
              .select("room_id")
              .in("room_id", directIds)
              .eq("user_id", otherUserId);

          if (otherError) throw otherError;

          if (otherMembers?.length) {
            router.push(`/community/rooms/${otherMembers[0].room_id}`);
            return;
          }
        }
      }

      const { data: newRoomId, error: createError } =
        await supabase.rpc("py_community_create_direct_chat", {
          p_target_id: otherUserId,
        });

      if (createError) throw createError;

      if (!newRoomId) {
        throw new Error("Chat ခန်း ID မရရှိပါ။");
      }

      router.push(`/community/rooms/${newRoomId}`);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "မသိသော Error ဖြစ်နေပါသည်။";

      setError("Chat ဖန်တီးမရပါ။ " + message);
      setSavingId("");
    }
  }

  async function findAndStartChat(decoded: string) {
    const value = decoded.trim();
    const uuidMatch = value.match(
      /^pyinsara:user:([0-9a-f-]{36})$/i
    );
    const customerMatch = value.match(
      /^pyinsara:customer:(PY-\d+)$/i
    );
    const rawCustomerCode = value.match(/^PY-\d+$/i);

    setQrOpen(false);
    setError("");

    let query = supabase.from("profiles").select("id");

    if (uuidMatch) {
      query = query.eq("id", uuidMatch[1]);
    } else if (customerMatch) {
      query = query.ilike("customer_code", customerMatch[1]);
    } else if (rawCustomerCode) {
      query = query.ilike("customer_code", rawCustomerCode[0]);
    } else {
      setError("Pyinsara QR Code မမှန်ပါ။");
      return;
    }

    const { data, error: lookupError } = await query.maybeSingle();

    if (lookupError || !data) {
      setError("ဒီ QR ပိုင်ရှင်ကို ရှာမတွေ့ပါ။");
      return;
    }

    if (data.id === userId) {
      setError("ကိုယ့် QR ကိုယ် ပြန်ဖတ်လို့မရပါ။");
      return;
    }

    await startChat(data.id);
  }

  useEffect(() => {
    if (!qrOpen) return;

    let cancelled = false;
    let scanner: any = null;

    async function openCamera() {
      try {
        const { Html5Qrcode } = await import("html5-qrcode");

        if (cancelled) return;

        scanner = new Html5Qrcode("pyinsara-new-chat-qr-reader");
        scannerRef.current = scanner;

        await scanner.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 230, height: 230 } },
          async (decoded: string) => {
            if (cancelled) return;

            try {
              await scanner.stop();
            } catch {}

            scannerRef.current = null;
            await findAndStartChat(decoded);
          },
          () => {}
        );
      } catch {
        if (!cancelled) {
          setQrOpen(false);
          setError(
            "Camera ဖွင့်မရပါ။ Browser Camera Permission ကို ခွင့်ပြုပေးပါ။"
          );
        }
      }
    }

    openCamera();

    return () => {
      cancelled = true;
      const activeScanner = scannerRef.current;
      scannerRef.current = null;

      if (activeScanner) {
        activeScanner.stop().catch(() => {});
      }
    };
  }, [qrOpen]);

  const filteredProfiles = (() => {
    const keyword = search.trim().toLowerCase();
    if (!keyword) return profiles;

    const localMatches = profiles.filter((profile) =>
      (profile.full_name || "").toLowerCase().includes(keyword) ||
      (profile.username || "").toLowerCase().includes(keyword) ||
      (profile.customer_code || "").toLowerCase().includes(keyword)
    );

    const unique = new Map<string, Profile>();
    [...localMatches, ...phoneMatches].forEach((profile) => {
      unique.set(profile.id, profile);
    });

    return Array.from(unique.values());
  })();

  if (loading) {
    return <OwlLoader className="min-h-screen bg-[#fffaf5]" />;
  }

  return (
    <main className="min-h-screen bg-[#fffaf5] pb-24 text-[#302326]">
      <header className="sticky top-0 z-20 bg-[#791e30] px-4 py-5 text-white shadow">
        <div className="mx-auto flex max-w-2xl items-center gap-3">
          <Link
            href="/community"
            className="rounded-lg border border-white/30 px-3 py-2"
          >
            ←
          </Link>
          <div>
            <h1 className="text-xl font-bold">New Chat</h1>
            <p className="text-xs text-[#f2dcae]">
              စကားပြောလိုသူကို ရှာဖွေပါ
            </p>
          </div>
        </div>

        <div className="mx-auto mt-4 max-w-2xl">
          <div className="flex items-center rounded-xl bg-white pr-2">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="အမည်၊ Username၊ Customer Code၊ ဖုန်းနံပါတ် ရှာပါ..."
              className="min-w-0 flex-1 rounded-xl bg-transparent px-4 py-3 text-sm text-[#302326] outline-none"
            />
            <button
              type="button"
              onClick={() => {
                setError("");
                setQrOpen(true);
              }}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#791e30] text-xl text-[#e2c17d]"
              aria-label="QR Scan"
              title="QR Scan"
            ><svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3" />
        <path d="M8 8l8 8M13 7l4 4M7 13l4 4" />
      </svg></button>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-2xl px-4 pt-4">
        {error && (
          <div className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        <p className="mb-3 text-sm font-bold text-[#791e30]">
          အသုံးပြုသူများ ({filteredProfiles.length})
        </p>

        <div className="overflow-hidden rounded-2xl border border-[#eadcc8] bg-white">
          {filteredProfiles.map((profile) => (
            <button
              key={profile.id}
              onClick={() => startChat(profile.id)}
              disabled={!!savingId}
              className="flex w-full items-center gap-3 border-b border-[#f1e8dd] px-4 py-3 text-left last:border-0 disabled:opacity-50"
            >
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#791e30] text-xl text-[#e2c17d]">
                🦉
              </div>

              <div className="min-w-0 flex-1">
                <p className="truncate font-bold">
                  {profile.full_name || profile.username || "အသုံးပြုသူ"}
                </p>
                {profile.username && (
                  <p className="truncate text-sm text-stone-500">
                    @{profile.username}
                  </p>
                )}
                {profile.customer_code && (
                  <p className="truncate text-xs text-[#b99558]">
                    {profile.customer_code}
                  </p>
                )}
              </div>

              <span className="text-sm font-bold text-[#b99558]">
                {savingId === profile.id ? "ဖွင့်နေသည်..." : "Chat →"}
              </span>
            </button>
          ))}

          {filteredProfiles.length === 0 && (
            <p className="p-8 text-center text-sm text-stone-500">
              အသုံးပြုသူ မတွေ့ပါ။
            </p>
          )}
        </div>
      </section>

      {qrOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-bold text-[#791e30]">
                QR Code Scan
              </h2>
              <button
                type="button"
                onClick={() => setQrOpen(false)}
                className="rounded-lg border px-3 py-1 text-lg"
              >
                ×
              </button>
            </div>

            <div
              id="pyinsara-new-chat-qr-reader"
              className="w-full overflow-hidden rounded-xl"
            />

            <p className="mt-3 text-center text-xs text-stone-500">
              တစ်ဖက်လူ၏ Pyinsara QR Code ကို ကင်မရာဖြင့် ဖတ်ပါ။
            </p>
          </div>
        </div>
      )}
    </main>
  );
}
