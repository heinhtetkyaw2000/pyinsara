"use client";

// Phase 3: call history. Community call tables live only in Supabase, so
// every query here is tolerant: a missing table/column yields an empty
// history instead of a crash.
import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import OwlLoader from "@/components/owl-loader";
import OwlBackground from "@/components/community/owl-background";

type CallRow = {
  id: string;
  room_id: string | null;
  call_type: string | null;
  started_by: string | null;
  status: string | null;
  started_at?: string | null;
  created_at?: string | null;
  answered_at?: string | null;
  ended_at?: string | null;
};

type Entry = {
  call: CallRow;
  outgoing: boolean;
  partnerName: string;
  myStatus: string;
  missed: boolean;
  statusLabel: string;
  when: string;
};

function statusLabel(call: CallRow, outgoing: boolean, whenMs: number): { label: string; missed: boolean } {
  const status = (call.status || "").toLowerCase();
  const expiredRinging = status === "ringing" && whenMs > 0 && Date.now() - whenMs > 2 * 60 * 1000;
  if (status === "ended") return { label: "ပြီးဆုံး", missed: false };
  if (status === "missed") return { label: "လွတ်သွား", missed: !outgoing };
  if (status === "rejected") {
    return outgoing
      ? { label: "တစ်ဖက်မှ ငြင်းပယ်", missed: false }
      : { label: "မကိုင် (ငြင်းပယ်)", missed: true };
  }
  if (expiredRinging) return { label: "လွတ်သွား", missed: !outgoing };
  if (status === "ringing") return { label: "ခေါ်ဆိုနေ", missed: false };
  if (status === "active") return { label: "လုပ်ဆောင်နေ", missed: false };
  return { label: status || "—", missed: false };
}

export default function CallHistoryPage() {
  const [loading, setLoading] = useState(true);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [error, setError] = useState("");
  const [signedIn, setSignedIn] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { data: auth } = await supabase.auth.getUser();
        const uid = auth?.user?.id || "";
        if (!uid) {
          if (active) { setSignedIn(false); setLoading(false); }
          return;
        }

        // 1) My participations (latest ~100). No order column is guaranteed
        //    on participants, so order by call time after fetching calls.
        let myParts: { call_id: string; status: string | null }[] = [];
        try {
          const { data, error: partError } = await supabase
            .from("py_community_call_participants")
            .select("call_id,status")
            .eq("user_id", uid)
            .limit(100);
          if (!partError && data) myParts = data as typeof myParts;
        } catch {}

        const myStatusByCall = new Map(myParts.map((p) => [p.call_id, p.status || ""]));
        const callIds = [...new Set(myParts.map((p) => p.call_id).filter(Boolean))];

        // 2) The calls themselves (select * tolerates column drift).
        let calls: CallRow[] = [];
        if (callIds.length) {
          try {
            const { data, error: callError } = await supabase
              .from("py_community_calls")
              .select("*")
              .in("id", callIds);
            if (!callError && data) calls = data as CallRow[];
          } catch {}
        }
        // Fallback: calls I started, in case participant rows are missing.
        if (!calls.length) {
          try {
            const { data, error: ownError } = await supabase
              .from("py_community_calls")
              .select("*")
              .eq("started_by", uid)
              .order("started_at", { ascending: false })
              .limit(100);
            if (!ownError && data) calls = data as CallRow[];
          } catch {}
        }

        // 3) Other participants -> partner per call.
        const partnerByCall = new Map<string, string>();
        if (calls.length) {
          try {
            const { data } = await supabase
              .from("py_community_call_participants")
              .select("call_id,user_id")
              .in("call_id", calls.map((c) => c.id));
            for (const row of (data || []) as { call_id: string; user_id: string }[]) {
              if (row.user_id !== uid && !partnerByCall.has(row.call_id)) {
                partnerByCall.set(row.call_id, row.user_id);
              }
            }
          } catch {}
        }
        for (const call of calls) {
          if (!partnerByCall.has(call.id) && call.started_by && call.started_by !== uid) {
            partnerByCall.set(call.id, call.started_by);
          }
        }

        // 4) Partner display names.
        const nameById = new Map<string, string>();
        const partnerIds = [...new Set(partnerByCall.values())];
        if (partnerIds.length) {
          try {
            const { data } = await supabase
              .from("profiles")
              .select("id,full_name,username")
              .in("id", partnerIds);
            for (const p of (data || []) as { id: string; full_name: string | null; username: string | null }[]) {
              nameById.set(p.id, p.full_name || (p.username ? `@${p.username}` : ""));
            }
          } catch {}
        }

        const built: Entry[] = calls
          .map((call) => {
            const when = call.started_at || call.created_at || "";
            const whenMs = when ? new Date(when).getTime() : 0;
            const outgoing = call.started_by === uid;
            const { label, missed } = statusLabel(call, outgoing, whenMs);
            const partnerId = partnerByCall.get(call.id) || "";
            return {
              call,
              outgoing,
              partnerName: (partnerId && nameById.get(partnerId)) || "အမည်မရှိ",
              myStatus: myStatusByCall.get(call.id) || "",
              missed,
              statusLabel: label,
              when,
            };
          })
          .sort((a, b) => (b.when || "").localeCompare(a.when || ""));

        if (active) setEntries(built);
      } catch {
        if (active) setError("Call မှတ်တမ်း ယူမရပါ။ ခဏနေမှ ထပ်ကြိုးစားပါ။");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, []);

  if (loading) return <OwlLoader className="min-h-screen bg-[#fffaf5]" />;

  return (
    <main className="py-community relative isolate min-h-screen bg-[#fffaf5] pb-24 text-[#302326]">
      <OwlBackground />
      <header className="sticky top-0 z-20 border-b border-[#eadcc8] bg-[#791e30] px-4 py-4 text-white shadow-sm">
        <div className="mx-auto flex max-w-2xl items-center gap-3">
          <Link href="/community" className="rounded-lg border border-white/30 px-3 py-2" aria-label="Community သို့ပြန်ရန်">←</Link>
          <div>
            <h1 className="text-xl font-bold">📞 Call မှတ်တမ်း</h1>
            <p className="text-xs text-[#f2dcae]">ဝင်လာ / ထွက်သွား Call များ</p>
          </div>
        </div>
      </header>

      <div className="relative z-10 mx-auto max-w-2xl px-4 pt-4">
        {!signedIn ? (
          <div className="rounded-2xl border border-[#eadcc8] bg-white p-6 text-center">
            <p className="font-bold text-[#791e30]">အရင် အကောင့်ဝင်ပါ</p>
            <Link href="/login" className="mt-4 inline-block rounded-xl bg-[#791e30] px-5 py-3 text-sm font-bold text-white">အကောင့်ဝင်ရန်</Link>
          </div>
        ) : error ? (
          <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>
        ) : entries.length === 0 ? (
          <div className="py-16 text-center">
            <div className="text-4xl">🦉</div>
            <p className="mt-3 font-bold text-[#791e30]">Call မှတ်တမ်း မရှိသေးပါ</p>
            <p className="mt-1 text-sm text-stone-500">Chat တစ်ခုမှ Voice / Video Call ခေါ်ပြီးလျှင် ဒီမှာ ပေါ်ပါမည်။</p>
          </div>
        ) : (
          <ul className="space-y-2">
            {entries.map(({ call, outgoing, partnerName, missed, statusLabel: label, when }) => {
              const isVideo = call.call_type === "video";
              const inner = (
                <>
                  <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-xl ${missed ? "bg-red-100" : "bg-[#791e30] text-[#e2c17d]"}`}>
                    {isVideo ? "🎥" : "📞"}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate font-bold ${missed ? "text-red-700" : "text-[#302326]"}`}>
                      {partnerName}
                      {missed && <span className="ml-2 rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white">လွတ်သွား</span>}
                    </span>
                    <span className="block text-xs text-stone-500">
                      {outgoing ? "↗ ထွက်သွား" : "↙ ဝင်လာ"} · {isVideo ? "Video" : "Voice"} · {label}
                    </span>
                    {when && (
                      <span className="block text-[11px] text-stone-400">
                        {new Date(when).toLocaleString("my-MM")}
                      </span>
                    )}
                  </span>
                  {call.room_id && <span className="shrink-0 rounded-lg bg-[#fff5e8] px-3 py-2 text-xs font-bold text-[#791e30]">ပြန်ခေါ်ရန်</span>}
                </>
              );
              const cls = `flex items-center gap-3 rounded-2xl border p-3 shadow-sm ${missed ? "border-red-200 bg-red-50" : "border-[#eadcc8] bg-white"}`;
              return (
                <li key={call.id}>
                  {call.room_id ? (
                    <Link href={`/community/rooms/${call.room_id}`} className={cls}>{inner}</Link>
                  ) : (
                    <div className={cls}>{inner}</div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </main>
  );
}
