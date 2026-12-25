"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { supabase } from "@/lib/supabase";

type Profile = {
  id: string;
  username: string | null;
  full_name: string | null;
  avatar_path?: string | null;
};

type FriendRequest = {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: string;
  created_at: string;
};

export default function FriendsPage() {
  const [userId, setUserId] = useState("");
  const [tab, setTab] = useState("qr");
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<Profile[]>([]);
  const [requests, setRequests] = useState<FriendRequest[]>([]);
  const [friends, setFriends] = useState<Profile[]>([]);
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const [scanTarget, setScanTarget] = useState<Profile | null>(null);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [scanning, setScanning] = useState(false);
  const scannerRef = useRef<any>(null);

  const loadData = useCallback(async (uid: string) => {
    const { data } = await supabase
      .from("py_community_friend_requests")
      .select("*")
      .or(`requester_id.eq.${uid},addressee_id.eq.${uid}`)
      .order("created_at", { ascending: false });

    const rows = (data || []) as FriendRequest[];
    setRequests(rows);

    const accepted = rows.filter((r) => r.status === "accepted");
    const ids = [...new Set(accepted.map((r) =>
      r.requester_id === uid ? r.addressee_id : r.requester_id
    ))];

    if (ids.length) {
      const { data: people } = await supabase
        .from("profiles")
        .select("id,username,full_name,avatar_path")
        .in("id", ids);

      const map: Record<string, Profile> = {};
      (people || []).forEach((p: Profile) => { map[p.id] = p; });
      setProfiles((old) => ({ ...old, ...map }));
      setFriends((people || []) as Profile[]);
    } else {
      setFriends([]);
    }
  }, []);

  useEffect(() => {
    const refreshFromRealtime = () => {
      if (userId) void loadData(userId);
    };
    window.addEventListener("pyinsara:data-changed", refreshFromRealtime);
    return () => window.removeEventListener("pyinsara:data-changed", refreshFromRealtime);
  }, [loadData, userId]);

  useEffect(() => {
    let active = true;
    supabase.auth.getUser().then(async ({ data }) => {
      if (!active) return;
      const uid = data.user?.id || "";
      setUserId(uid);
      if (uid) await loadData(uid);
    });
    return () => {
      active = false;
      if (scannerRef.current) {
        scannerRef.current.stop().catch(() => {});
      }
    };
  }, [loadData]);

  const lookupProfile = async (id: string) => {
    const { data, error } = await supabase.rpc(
      "py_community_lookup_qr_user",
      { p_qr: `pyinsara:user:${id}` }
    );

    const profile = Array.isArray(data) ? data[0] : null;

    if (error || !profile) {
      setMessage("အသုံးပြုသူ မတွေ့ပါ။ " + (error?.message || ""));
      setScanTarget(null);
      return;
    }
    setScanTarget(profile as Profile);
    setMessage("");
  };

  const searchPeople = async () => {
    const term = search.trim().replace(/^@/, "");
    if (!term) return;
    setLoading(true);
    const { data, error } = await supabase
      .from("profiles")
      .select("id,username,full_name,avatar_path")
      .ilike("username", `%${term}%`)
      .neq("id", userId)
      .limit(20);

    setResults((data || []) as Profile[]);
    setMessage(error ? "ရှာဖွေမှု မအောင်မြင်ပါ။" : "");
    setLoading(false);
  };

  const sendRequest = async (targetId: string) => {
    setLoading(true);
    const { error } = await supabase.rpc(
      "py_community_send_friend_request",
      { p_target_id: targetId }
    );
    setMessage(error ? error.message : "Friend Request ပို့ပြီးပါပြီ။");
    if (!error && userId) await loadData(userId);
    setLoading(false);
  };

  const respond = async (requestId: string, action: "accepted" | "rejected") => {
    setLoading(true);
    const { error } = await supabase.rpc(
      "py_community_respond_friend_request",
      { p_request_id: requestId, p_action: action }
    );
    setMessage(error ? error.message : action === "accepted"
      ? "Friend အဖြစ် လက်ခံပြီးပါပြီ။"
      : "Request ကို ငြင်းပယ်ပြီးပါပြီ။");
    if (!error && userId) await loadData(userId);
    setLoading(false);
  };

  const startScanner = async () => {
    try {
      setMessage("");
      const { Html5Qrcode } = await import("html5-qrcode");
      const scanner = new Html5Qrcode("pyinsara-qr-reader");
      scannerRef.current = scanner;
      await scanner.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 230, height: 230 } },
        async (decoded: string) => {
          await scanner.stop();
          scannerRef.current = null;
          setScanning(false);
          const match = decoded.match(/^pyinsara:user:([0-9a-f-]{36})$/i);
          if (!match) {
            setMessage("Pyinsara Friend QR မဟုတ်ပါ။");
            return;
          }
          await lookupProfile(match[1]);
        },
        () => {}
      );
      setScanning(true);
    } catch {
      setMessage("Camera ဖွင့်မရပါ။ Browser Camera Permission ကို ခွင့်ပြုပေးပါ။");
      setScanning(false);
    }
  };

  const stopScanner = async () => {
    if (scannerRef.current) {
      try { await scannerRef.current.stop(); } catch {}
      scannerRef.current = null;
    }
    setScanning(false);
  };

  const incoming = requests.filter(
    (r) => r.addressee_id === userId && r.status === "pending"
  );
  const outgoing = requests.filter(
    (r) => r.requester_id === userId && r.status === "pending"
  );

  const person = (id: string) => profiles[id];

  if (!userId) {
    return <main className="min-h-screen bg-[#fffaf5] p-6 text-center text-[#302326]">Login ဝင်ပေးပါ။</main>;
  }

  return (
    <main className="min-h-screen bg-[#fffaf5] text-[#302326]">
      <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-[#eadccf] bg-[#fffaf5] px-4 py-4">
        <Link href="/community" className="text-xl">←</Link>
        <div>
          <h1 className="text-lg font-bold text-[#791e30]">သူငယ်ချင်းများ</h1>
          <p className="text-xs text-[#8b7772]">Pyinsara Friends</p>
        </div>
      </header>

      <div className="mx-auto max-w-xl p-4">
        <div className="grid grid-cols-4 gap-2">
          {[
            ["qr", "My QR"],
            ["scan", "Scan"],
            ["search", "ရှာရန်"],
            ["friends", "Friends"],
          ].map(([key, label]) => (
            <button key={key} onClick={() => {
              setTab(key);
              setMessage("");
              setScanTarget(null);
              if (key !== "scan") stopScanner();
            }} className={`rounded-xl px-2 py-3 text-sm font-semibold ${tab === key ? "bg-[#791e30] text-white" : "bg-white text-[#791e30] border border-[#eadccf]"}`}>
              {label}
            </button>
          ))}
        </div>

        {message && (
          <p className="mt-4 rounded-xl bg-[#f5e9e5] p-3 text-sm text-[#791e30]">{message}</p>
        )}

        {tab === "qr" && (
          <section className="mt-6 rounded-2xl border border-[#eadccf] bg-white p-6 text-center shadow-sm">
            <h2 className="text-lg font-bold">ကိုယ့် Friend QR Code</h2>
            <p className="mt-2 text-sm text-[#8b7772]">ဒီ QR ကို သူငယ်ချင်းဆီ ပြပေးပါ။ Scan ဖတ်ပြီး Add Friend လုပ်နိုင်ပါတယ်။</p>
            <div className="mx-auto my-6 inline-block rounded-xl bg-white p-3">
              <QRCodeSVG value={`pyinsara:user:${userId}`} size={230} level="H" />
            </div>
            <p className="break-all text-xs text-[#8b7772]">Pyinsara User QR</p>
          </section>
        )}

        {tab === "scan" && (
          <section className="mt-6 rounded-2xl border border-[#eadccf] bg-white p-5">
            <h2 className="text-lg font-bold">QR Code Scan ဖတ်ရန်</h2>
            <p className="mt-2 text-sm text-[#8b7772]">သူငယ်ချင်းရဲ့ Pyinsara QR ကို Camera နဲ့ Scan ဖတ်ပါ။</p>
            <div id="pyinsara-qr-reader" className="mt-4 min-h-24 overflow-hidden rounded-xl" />
            {!scanning ? (
              <button onClick={startScanner} className="mt-3 w-full rounded-xl bg-[#791e30] p-3 font-semibold text-white">Camera ဖွင့်မယ်</button>
            ) : (
              <button onClick={stopScanner} className="mt-3 w-full rounded-xl border border-[#791e30] p-3 font-semibold text-[#791e30]">Scan ရပ်မယ်</button>
            )}
            {scanTarget && (
              <div className="mt-5 rounded-xl bg-[#fffaf5] p-4">
                <PersonCard profile={scanTarget} />
                <button disabled={loading} onClick={() => sendRequest(scanTarget.id)} className="mt-4 w-full rounded-xl bg-[#791e30] p-3 font-semibold text-white disabled:opacity-50">Add Friend</button>
              </div>
            )}
          </section>
        )}

        {tab === "search" && (
          <section className="mt-6">
            <h2 className="mb-3 font-bold">Username နဲ့ ရှာမယ်</h2>
            <div className="flex gap-2">
              <input value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => e.key === "Enter" && searchPeople()} placeholder="@username" className="min-w-0 flex-1 rounded-xl border border-[#ddc9bb] bg-white px-4 py-3 outline-none focus:border-[#791e30]" />
              <button disabled={loading} onClick={searchPeople} className="rounded-xl bg-[#791e30] px-5 font-semibold text-white">ရှာမယ်</button>
            </div>
            <div className="mt-4 space-y-3">
              {results.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-3 rounded-xl border border-[#eadccf] bg-white p-3">
                  <PersonCard profile={p} />
                  <button disabled={loading} onClick={() => sendRequest(p.id)} className="shrink-0 rounded-lg bg-[#791e30] px-3 py-2 text-sm text-white">Add</button>
                </div>
              ))}
            </div>
          </section>
        )}

        {tab === "friends" && (
          <section className="mt-6 space-y-6">
            <div>
              <h2 className="mb-3 font-bold">လက်ခံရန် Request ({incoming.length})</h2>
              {incoming.length === 0 && <p className="text-sm text-[#8b7772]">ဝင်လာတဲ့ Request မရှိသေးပါ။</p>}
              {incoming.map((r) => (
                <div key={r.id} className="mb-3 rounded-xl border border-[#eadccf] bg-white p-3">
                  <PersonCard profile={person(r.requester_id)} fallbackId={r.requester_id} />
                  <div className="mt-3 flex gap-2">
                    <button disabled={loading} onClick={() => respond(r.id, "accepted")} className="flex-1 rounded-lg bg-[#791e30] p-2 text-sm text-white">လက်ခံမယ်</button>
                    <button disabled={loading} onClick={() => respond(r.id, "rejected")} className="flex-1 rounded-lg border border-[#ddc9bb] p-2 text-sm">ငြင်းမယ်</button>
                  </div>
                </div>
              ))}
            </div>

            <div>
              <h2 className="mb-3 font-bold">ပို့ထားသော Request ({outgoing.length})</h2>
              {outgoing.map((r) => (
                <div key={r.id} className="mb-2 rounded-xl border border-[#eadccf] bg-white p-3">
                  <PersonCard profile={person(r.addressee_id)} fallbackId={r.addressee_id} />
                  <p className="mt-2 text-xs text-[#8b7772]">လက်ခံရန် စောင့်ဆိုင်းနေသည်</p>
                </div>
              ))}
            </div>

            <div>
              <h2 className="mb-3 font-bold">ကျွန်ုပ်၏ Friends ({friends.length})</h2>
              {friends.length === 0 && <p className="text-sm text-[#8b7772]">Friend မရှိသေးပါ။</p>}
              {friends.map((p) => (
                <div key={p.id} className="mb-2 rounded-xl border border-[#eadccf] bg-white p-3">
                  <PersonCard profile={p} />
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}

function PersonCard({ profile, fallbackId }: { profile?: Profile; fallbackId?: string }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#f2e3dc] font-bold text-[#791e30]">
        {(profile?.full_name || profile?.username || "?").slice(0, 1).toUpperCase()}
      </div>
      <div className="min-w-0">
        <p className="truncate font-semibold">{profile?.full_name || "Pyinsara User"}</p>
        <p className="truncate text-xs text-[#8b7772]">
          {profile?.username ? `@${profile.username}` : fallbackId || ""}
        </p>
      </div>
    </div>
  );
}
