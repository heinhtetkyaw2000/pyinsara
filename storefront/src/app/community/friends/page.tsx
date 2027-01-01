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
  const [qrError, setQrError] = useState("");
  const [qrFileScanning, setQrFileScanning] = useState(false);
  const scannerRef = useRef<any>(null);
  const qrGenerationRef = useRef(0);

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
      qrGenerationRef.current += 1;
      if (scannerRef.current) {
        const activeScanner = scannerRef.current;
        scannerRef.current = null;
        activeScanner.stop().catch(() => {}).finally(() => {
          try { activeScanner.clear(); } catch {}
        });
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
    setMessage(error ? error.message : "သူငယ်ချင်းဖိတ်ခေါ်မှု ပို့ပြီးပါပြီ။");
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
      ? "သူငယ်ချင်း အဖြစ် လက်ခံပြီးပါပြီ။"
      : "တောင်းဆိုမှု ကို ငြင်းပယ်ပြီးပါပြီ။");
    if (!error && userId) await loadData(userId);
    setLoading(false);
  };

  const handleDecodedQr = async (decoded: string) => {
    const match = decoded.match(/^pyinsara:user:([0-9a-f-]{36})$/i);
    if (!match) {
      setMessage("ပဉ္စရာ သူငယ်ချင်း QR မဟုတ်ပါ။");
      return;
    }
    await lookupProfile(match[1]);
  };

  const startScanner = async () => {
    const generation = ++qrGenerationRef.current;
    try {
      setMessage("");
      setQrError("");
      const { Html5Qrcode } = await import("html5-qrcode");
      if (generation !== qrGenerationRef.current) return;
      const scanner = new Html5Qrcode("pyinsara-qr-reader");
      scannerRef.current = scanner;
      await scanner.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 230, height: 230 } },
        async (decoded: string) => {
          if (generation !== qrGenerationRef.current) return;
          qrGenerationRef.current += 1;
          try { await scanner.stop(); } catch {}
          try { scanner.clear(); } catch {}
          if (scannerRef.current === scanner) scannerRef.current = null;
          setScanning(false);
          await handleDecodedQr(decoded);
        },
        () => {}
      );
      if (generation !== qrGenerationRef.current) {
        try { await scanner.stop(); } catch {}
        try { scanner.clear(); } catch {}
        if (scannerRef.current === scanner) scannerRef.current = null;
        return;
      }
      setScanning(true);
    } catch {
      if (generation === qrGenerationRef.current) {
        setQrError("ကင်မရာ ဖွင့်မရပါ။ App ဆက်တင်မှာ ကင်မရာ ခွင့်ပြုချက် ဖွင့်ပေးပါ။ မရသေးရင် QR ပုံတင်ပြီး ဖတ်နိုင်ပါသည်။");
        setScanning(false);
      }
    }
  };

  const stopScanner = async () => {
    qrGenerationRef.current += 1;
    if (scannerRef.current) {
      const activeScanner = scannerRef.current;
      scannerRef.current = null;
      try { await activeScanner.stop(); } catch {}
      try { activeScanner.clear(); } catch {}
    }
    setScanning(false);
  };

  const scanQrImage = async (file: File | undefined) => {
    if (!file || qrFileScanning) return;
    const generation = ++qrGenerationRef.current;
    setQrFileScanning(true);
    setQrError("");
    setMessage("");
    setScanning(false);
    const activeScanner = scannerRef.current;
    scannerRef.current = null;
    if (activeScanner) {
      try { await activeScanner.stop(); } catch {}
      try { activeScanner.clear(); } catch {}
    }
    let scanner: any = null;
    try {
      const { Html5Qrcode } = await import("html5-qrcode");
      if (generation !== qrGenerationRef.current) return;
      scanner = new Html5Qrcode("pyinsara-qr-reader");
      scannerRef.current = scanner;
      const decoded = await scanner.scanFile(file, false);
      if (generation !== qrGenerationRef.current) return;
      try { scanner.clear(); } catch {}
      if (scannerRef.current === scanner) scannerRef.current = null;
      await handleDecodedQr(decoded);
    } catch {
      if (generation === qrGenerationRef.current) {
        setQrError("QR ပုံထဲမှာ QR ကုဒ် မတွေ့ပါ။ ပုံ ရှင်းရှင်းလင်းလင်း ဖြစ်အောင် ပြန်တင်ကြည့်ပါ။");
      }
    } finally {
      if (scanner && scannerRef.current === scanner) scannerRef.current = null;
      setQrFileScanning(false);
    }
  };

  const incoming = requests.filter(
    (r) => r.addressee_id === userId && r.status === "pending"
  );
  const outgoing = requests.filter(
    (r) => r.requester_id === userId && r.status === "pending"
  );

  const person = (id: string) => profiles[id];

  if (!userId) {
    return <main className="min-h-screen bg-[#fffaf5] p-6 text-center text-[#302326]">အကောင့်ဝင်ပေးပါ။</main>;
  }

  return (
    <main className="min-h-screen bg-[#fffaf5] text-[#302326]">
      <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-[#eadccf] bg-[#fffaf5] px-4 py-4">
        <Link href="/community" className="text-xl">←</Link>
        <div>
          <h1 className="text-lg font-bold text-[#791e30]">သူငယ်ချင်းများ</h1>
        </div>
      </header>

      <div className="mx-auto max-w-xl p-4">
        <div className="grid grid-cols-4 gap-2">
          {[
            ["qr", "ကျွန်ုပ်၏ QR"],
            ["scan", "ဖတ်ရန်"],
            ["search", "ရှာရန်"],
            ["friends", "သူငယ်ချင်းများ"],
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
            <h2 className="text-lg font-bold">ကျွန်ုပ်၏ QR</h2>
            <div className="mx-auto my-6 inline-block rounded-xl bg-white p-3">
              <QRCodeSVG value={`pyinsara:user:${userId}`} size={230} level="H" />
            </div>
          </section>
        )}

        {tab === "scan" && (
          <section className="mt-6 rounded-2xl border border-[#eadccf] bg-white p-5">
            <h2 className="text-lg font-bold">QR ဖတ်ရန်</h2>
            <div id="pyinsara-qr-reader" className="mt-4 min-h-24 overflow-hidden rounded-xl" />
            {qrError && (
              <p className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{qrError}</p>
            )}
            {!scanning ? (
              <button onClick={startScanner} className="mt-3 w-full rounded-xl bg-[#791e30] p-3 font-semibold text-white">ကင်မရာ ဖွင့်မယ်</button>
            ) : (
              <button onClick={stopScanner} className="mt-3 w-full rounded-xl border border-[#791e30] p-3 font-semibold text-[#791e30]">ဖတ်ရန် ရပ်မယ်</button>
            )}
            <label className={`mt-2 block cursor-pointer rounded-xl border border-[#791e30] p-3 text-center font-semibold text-[#791e30] ${qrFileScanning ? "opacity-60" : ""}`}>
              {qrFileScanning ? "QR ပုံ ဖတ်နေသည်..." : "QR ပုံတင်ပြီး ဖတ်ရန်"}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                disabled={qrFileScanning}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  void scanQrImage(file);
                }}
              />
            </label>
            {scanTarget && (
              <div className="mt-5 rounded-xl bg-[#fffaf5] p-4">
                <PersonCard profile={scanTarget} />
                <button disabled={loading} onClick={() => sendRequest(scanTarget.id)} className="mt-4 w-full rounded-xl bg-[#791e30] p-3 font-semibold text-white disabled:opacity-50">သူငယ်ချင်းထည့်ရန်</button>
              </div>
            )}
          </section>
        )}

        {tab === "search" && (
          <section className="mt-6">
            <h2 className="mb-3 font-bold">အမည်ဖြင့် ရှာရန်</h2>
            <div className="flex gap-2">
              <input value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => e.key === "Enter" && searchPeople()} placeholder="@username" className="min-w-0 flex-1 rounded-xl border border-[#ddc9bb] bg-white px-4 py-3 outline-none focus:border-[#791e30]" />
              <button disabled={loading} onClick={searchPeople} className="rounded-xl bg-[#791e30] px-5 font-semibold text-white">ရှာမယ်</button>
            </div>
            <div className="mt-4 space-y-3">
              {results.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-3 rounded-xl border border-[#eadccf] bg-white p-3">
                  <PersonCard profile={p} />
                  <button disabled={loading} onClick={() => sendRequest(p.id)} className="shrink-0 rounded-lg bg-[#791e30] px-3 py-2 text-sm text-white">ထည့်ရန်</button>
                </div>
              ))}
            </div>
          </section>
        )}

        {tab === "friends" && (
          <section className="mt-6 space-y-6">
            <div>
              <h2 className="mb-3 font-bold">လက်ခံရန် တောင်းဆိုမှု ({incoming.length})</h2>
              {incoming.length === 0 && <p className="text-sm text-[#8b7772]">တောင်းဆိုမှု မရှိသေးပါ။</p>}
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
              <h2 className="mb-3 font-bold">ပို့ထားသော တောင်းဆိုမှု ({outgoing.length})</h2>
              {outgoing.map((r) => (
                <div key={r.id} className="mb-2 rounded-xl border border-[#eadccf] bg-white p-3">
                  <PersonCard profile={person(r.addressee_id)} fallbackId={r.addressee_id} />
                  <p className="mt-2 text-xs text-[#8b7772]">လက်ခံရန် စောင့်ဆိုင်းနေသည်</p>
                </div>
              ))}
            </div>

            <div>
              <h2 className="mb-3 font-bold">သူငယ်ချင်းများ ({friends.length})</h2>
              {friends.length === 0 && <p className="text-sm text-[#8b7772]">သူငယ်ချင်း မရှိသေးပါ။</p>}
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
        <p className="truncate font-semibold">{profile?.full_name || "ပဉ္စရာ အသုံးပြုသူ"}</p>
        <p className="truncate text-xs text-[#8b7772]">
          {profile?.username ? `@${profile.username}` : fallbackId || ""}
        </p>
      </div>
    </div>
  );
}
