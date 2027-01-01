"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

type Report = {
  id: string;
  reporter_id: string;
  reported_user_id: string | null;
  room_id: string | null;
  message_id: string | null;
  channel_id: string | null;
  post_id: string | null;
  reason: string;
  status: string;
  created_at: string;
};

// Admin စစ်ဆေးမှုကို is_admin() RPC ဖြင့် လုပ်သည် (Admin Login /
// ငွေပေးချေမှုဆက်တင် နှင့် တူညီသည်)။ admin_users ကို fallback သုံးသည်။
async function checkAdmin(userId: string): Promise<"admin" | "denied" | "error"> {
  const { data: isAdmin, error: rpcError } = await supabase.rpc("is_admin");
  if (!rpcError && isAdmin === true) return "admin";
  const { data: admin, error: tableError } = await supabase
    .from("admin_users")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (!tableError && admin) return "admin";
  if (!rpcError || !tableError) return "denied";
  return "error";
}

export default function AdminCommunityPage() {
  const [reports, setReports] = useState<Report[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [filter, setFilter] = useState<"open" | "all">("open");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) {
      setError("စီမံခန့်ခွဲသူ အကောင့်ဖြင့် ဝင်ပါ။");
      setLoading(false);
      return;
    }
    const adminCheck = await checkAdmin(auth.user.id);
    if (adminCheck === "denied") {
      setError("ဒီစာမျက်နှာကို စီမံခန့်ခွဲသူသာ အသုံးပြုနိုင်ပါသည်။");
      setLoading(false);
      return;
    }
    if (adminCheck === "error") {
      setError("ခွင့်ပြုချက် စစ်ဆေးမရပါ။ ခဏနေမှ ပြန်ကြိုးစားပါ။");
      setLoading(false);
      return;
    }
    try {
      const { data, error: reportError } = await supabase
        .from("py_community_reports")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200);
      if (reportError) throw reportError;
      const rows = (data || []) as Report[];
      setReports(rows);
      const ids = Array.from(new Set(rows.flatMap((r) =>
        [r.reporter_id, r.reported_user_id].filter(Boolean) as string[])));
      if (ids.length) {
        const { data: profs } = await supabase.from("profiles")
          .select("id,full_name,username").in("id", ids);
        setNames(Object.fromEntries((profs || []).map((pr: any) => [
          pr.id, pr.full_name || pr.username || "အမည်မရှိ",
        ])));
      }
    } catch {
      setReports([]);
      setError("တိုင်ကြားချက်များ ရယူမရသေးပါ။ Phase 2 Database SQL run ပြီးမှ ပေါ်လာပါမည်။");
    }
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function setStatus(report: Report, status: string) {
    try {
      const { error: updateError } = await supabase
        .from("py_community_reports")
        .update({ status })
        .eq("id", report.id);
      if (updateError) throw updateError;
      setReports((prev) => prev.map((r) => r.id === report.id ? { ...r, status } : r));
      setNotice(status === "resolved" ? "ဖြေရှင်းပြီးအဖြစ် မှတ်ပြီးပါပြီ။" : "ပယ်ချပြီးအဖြစ် မှတ်ပြီးပါပြီ။");
    } catch {
      setError("အခြေအနေ ပြောင်းမရပါ။");
    }
  }

  const visible = filter === "open" ? reports.filter((r) => r.status === "open") : reports;

  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      <Link href="/admin" className="text-sm font-bold text-[#791e30]">← စီမံခန့်ခွဲမှု ပင်မ</Link>
      <h1 className="mt-2 text-xl font-extrabold text-[#541522]">🛡️ Community တိုင်ကြားချက်များ</h1>
      <p className="mt-1 text-sm text-stone-500">
        အဖွဲ့ဝင်များ တိုင်ကြားထားသော စာ/အသုံးပြုသူများကို စစ်ဆေးပြီး ဖြေရှင်းပါ။
      </p>

      <div className="mt-4 flex gap-2">
        <button type="button" onClick={() => setFilter("open")} className={`rounded-xl px-4 py-2 text-sm font-bold ${filter === "open" ? "bg-[#791e30] text-white" : "bg-white text-[#791e30]"}`}>
          မဖြေရှင်းရသေး ({reports.filter((r) => r.status === "open").length})
        </button>
        <button type="button" onClick={() => setFilter("all")} className={`rounded-xl px-4 py-2 text-sm font-bold ${filter === "all" ? "bg-[#791e30] text-white" : "bg-white text-[#791e30]"}`}>
          အားလုံး ({reports.length})
        </button>
        <button type="button" onClick={() => void load()} className="rounded-xl bg-white px-4 py-2 text-sm font-bold text-[#791e30]">↻ ပြန်ဖတ်ရန်</button>
      </div>

      {error && <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {notice && <div className="mt-4 rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-800">{notice}</div>}

      {loading ? (
        <p className="py-10 text-center text-stone-500">ယူနေသည်...</p>
      ) : visible.length === 0 ? (
        <div className="mt-4 rounded-2xl border border-[#eadcc8] bg-white p-8 text-center">
          <div className="text-4xl">🦉</div>
          <p className="mt-2 font-bold text-[#791e30]">တိုင်ကြားချက် မရှိသေးပါ</p>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {visible.map((report) => (
            <article key={report.id} className="rounded-2xl border border-[#eadcc8] bg-white p-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500">
                <span>{new Date(report.created_at).toLocaleString("my-MM")}</span>
                <span className={`rounded-full px-2 py-0.5 font-bold ${report.status === "open" ? "bg-red-50 text-red-700" : "bg-stone-100 text-stone-500"}`}>
                  {report.status === "open" ? "မဖြေရှင်းရသေး" : report.status === "resolved" ? "ဖြေရှင်းပြီး" : "ပယ်ချပြီး"}
                </span>
              </div>
              <p className="mt-2 text-sm">
                <b>တိုင်ကြားသူ:</b> {names[report.reporter_id] || "အမည်မရှိ"}
                {report.reported_user_id && <> · <b>တိုင်ကြားခံရသူ:</b> {names[report.reported_user_id] || "အမည်မရှိ"}</>}
              </p>
              <p className="mt-1 whitespace-pre-wrap break-words text-sm">{report.reason}</p>
              {report.room_id && (
                <Link href={`/community/rooms/${report.room_id}`} className="mt-1 inline-block text-xs font-bold text-[#791e30] underline">
                  Chat ခန်းကို ကြည့်ရန် →
                </Link>
              )}
              {report.status === "open" && (
                <div className="mt-3 flex gap-2">
                  <button type="button" onClick={() => void setStatus(report, "resolved")} className="rounded-xl bg-[#791e30] px-4 py-2 text-sm font-bold text-white">✅ ဖြေရှင်းပြီး</button>
                  <button type="button" onClick={() => void setStatus(report, "dismissed")} className="rounded-xl bg-stone-100 px-4 py-2 text-sm font-bold">ပယ်ချရန်</button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
