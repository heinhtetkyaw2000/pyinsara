"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type WalletRequest = {
  id: string;
  user_id: string;
  request_type: "topup" | "withdraw";
  amount_mmk: number;
  payment_method: string;
  reference_number: string | null;
  proof_path: string | null;
  status: "pending" | "approved" | "rejected";
  admin_note: string | null;
  created_at: string;
};

const money = (n: number) => Number(n || 0).toLocaleString("en-US") + " MMK";

export default function AdminWalletPage() {
  const [requests, setRequests] = useState<WalletRequest[]>([]);
  const [filter, setFilter] = useState("pending");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [proofUrls, setProofUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");

  const loadRequests = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("wallet_requests")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      setMessage(error.message);
      setLoading(false);
      return;
    }

    const rows = (data || []) as WalletRequest[];
    setRequests(rows);

    const paths = rows.filter(r => r.proof_path).map(r => r.proof_path as string);
    if (paths.length) {
      const results = await Promise.all(paths.map(async path => {
        const { data: signed } = await supabase.storage
          .from("wallet-proofs")
          .createSignedUrl(path, 3600);
        return signed?.signedUrl ? [path, signed.signedUrl] as const : null;
      }));
      setProofUrls(Object.fromEntries(results.filter(Boolean) as [string, string][]));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    supabase.auth.getUser().then(({ data }) => {
      if (!active) return;
      if (!data.user) {
        setMessage("Admin Login အရင်ဝင်ပါ။");
        setLoading(false);
        return;
      }
      supabase.rpc("is_admin").then(({ data: isAdmin, error }) => {
        if (!active) return;
        if (error || !isAdmin) {
          setMessage("Admin ခွင့်ပြုချက် မရှိပါ။");
          setLoading(false);
          return;
        }
        loadRequests();
      });
    });
    return () => { active = false; };
  }, [loadRequests]);

  async function review(id: string, approve: boolean) {
    const action = approve ? "အတည်ပြု" : "ပယ်ချ";
    if (!window.confirm(`ဒီ Wallet တောင်းဆိုမှုကို ${action}မှာ သေချာပါသလား။`)) return;

    setBusy(id);
    setMessage("");
    const { data, error } = await supabase.rpc("review_wallet_request", {
      p_request_id: id,
      p_approve: approve,
      p_admin_note: notes[id]?.trim() || null,
    });

    if (error) {
      setMessage(error.message);
    } else if (data?.success) {
      setMessage(`Wallet တောင်းဆိုမှု ${action}ပြီးပါပြီ။`);
      await loadRequests();
    } else {
      setMessage("လုပ်ဆောင်မှု မအောင်မြင်ပါ။");
    }
    setBusy("");
  }

  const filtered = filter === "all"
    ? requests
    : requests.filter(r => r.status === filter);

  const pending = requests.filter(r => r.status === "pending").length;
  const topups = requests.filter(r => r.request_type === "topup" && r.status === "pending").length;
  const withdrawals = requests.filter(r => r.request_type === "withdraw" && r.status === "pending").length;

  return (
    <main className="min-h-screen bg-gray-50 p-4 md:p-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-bold tracking-widest text-amber-600">PYINSARA ADMIN</p>
            <h1 className="text-2xl font-bold text-red-900 md:text-3xl">Wallet Management</h1>
            <p className="mt-1 text-sm text-gray-500">ငွေဖြည့်နှင့် ငွေထုတ် တောင်းဆိုမှုများ</p>
          </div>
          <button onClick={loadRequests} disabled={loading}
            className="rounded-xl border border-amber-300 bg-white px-4 py-2 font-semibold text-red-800 shadow-sm">
            ပြန်စစ်မည် ↻
          </button>
        </header>

        <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-2xl bg-gradient-to-r from-red-900 to-red-700 p-5 text-white shadow">
            <p className="text-sm text-red-100">စစ်ဆေးရန် စုစုပေါင်း</p>
            <p className="mt-2 text-3xl font-bold">{pending}</p>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-white p-5 shadow-sm">
            <p className="text-sm text-gray-500">ငွေဖြည့် Pending</p>
            <p className="mt-2 text-3xl font-bold text-green-700">{topups}</p>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-white p-5 shadow-sm">
            <p className="text-sm text-gray-500">ငွေထုတ် Pending</p>
            <p className="mt-2 text-3xl font-bold text-orange-600">{withdrawals}</p>
          </div>
        </section>

        <section className="rounded-2xl border border-amber-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap gap-2">
            {[
              ["pending", "စစ်ဆေးရန်"],
              ["approved", "အတည်ပြုပြီး"],
              ["rejected", "ပယ်ချပြီး"],
              ["all", "အားလုံး"],
            ].map(([value, label]) => (
              <button key={value} onClick={() => setFilter(value)}
                className={`rounded-xl px-4 py-2 text-sm font-semibold ${filter === value ? "bg-red-800 text-white" : "bg-gray-100 text-gray-700"}`}>
                {label}
              </button>
            ))}
          </div>
        </section>

        {message && <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-gray-800">{message}</p>}

        {loading ? (
          <p className="p-8 text-center text-gray-500">Loading...</p>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl border bg-white p-10 text-center text-gray-500">
            ဒီအမျိုးအစားမှာ တောင်းဆိုမှု မရှိသေးပါ။
          </div>
        ) : (
          <section className="grid gap-4 lg:grid-cols-2">
            {filtered.map(r => (
              <article key={r.id} className="overflow-hidden rounded-2xl border border-amber-200 bg-white shadow-sm">
                <div className="flex items-center justify-between gap-3 border-b bg-gray-50 p-4">
                  <div>
                    <p className="font-bold text-gray-900">
                      {r.request_type === "topup" ? "ငွေဖြည့် တောင်းဆိုမှု" : "ငွေထုတ် တောင်းဆိုမှု"}
                    </p>
                    <p className="mt-1 text-xs text-gray-500">{new Date(r.created_at).toLocaleString()}</p>
                  </div>
                  <span className={`rounded-full px-3 py-1 text-xs font-bold ${r.status === "approved" ? "bg-green-100 text-green-800" : r.status === "rejected" ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-800"}`}>
                    {r.status === "approved" ? "အတည်ပြုပြီး" : r.status === "rejected" ? "ပယ်ချပြီး" : "စစ်ဆေးရန်"}
                  </span>
                </div>

                <div className="space-y-3 p-4">
                  <div className="flex justify-between gap-3">
                    <span className="text-sm text-gray-500">ငွေပမာဏ</span>
                    <strong className="text-lg text-red-800">{money(r.amount_mmk)}</strong>
                  </div>
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="text-gray-500">နည်းလမ်း</span>
                    <strong>{r.payment_method}</strong>
                  </div>
                  <div className="break-all text-sm">
                    <span className="text-gray-500">Customer ID: </span>{r.user_id}
                  </div>
                  {r.reference_number && (
                    <div className="break-all text-sm">
                      <span className="text-gray-500">Transaction / Account: </span>{r.reference_number}
                    </div>
                  )}

                  {r.proof_path && (
                    <div className="rounded-xl bg-gray-50 p-3">
                      <p className="mb-2 text-sm font-semibold">ငွေလွှဲအထောက်အထား</p>
                      {proofUrls[r.proof_path] ? (
                        <a href={proofUrls[r.proof_path]} target="_blank" rel="noreferrer">
                          <img src={proofUrls[r.proof_path]} alt="Payment proof"
                            className="max-h-64 w-full rounded-lg object-contain" />
                        </a>
                      ) : <p className="text-xs text-gray-500">ပုံကို ဖွင့်မရပါ။</p>}
                    </div>
                  )}

                  {r.admin_note && <p className="text-sm text-gray-600">မှတ်ချက်: {r.admin_note}</p>}

                  {r.status === "pending" && (
                    <>
                      <textarea value={notes[r.id] || ""}
                        onChange={e => setNotes(prev => ({ ...prev, [r.id]: e.target.value }))}
                        placeholder="Admin မှတ်ချက် (မဖြစ်မနေ မဟုတ်ပါ)"
                        className="w-full rounded-xl border p-3 text-sm" rows={2} />
                      <div className="grid grid-cols-2 gap-2">
                        <button disabled={busy === r.id} onClick={() => review(r.id, true)}
                          className="rounded-xl bg-green-700 px-3 py-3 font-bold text-white disabled:opacity-50">
                          {busy === r.id ? "လုပ်ဆောင်နေသည်..." : "✓ Approve"}
                        </button>
                        <button disabled={busy === r.id} onClick={() => review(r.id, false)}
                          className="rounded-xl bg-red-700 px-3 py-3 font-bold text-white disabled:opacity-50">
                          ✕ Reject
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </article>
            ))}
          </section>
        )}
      </div>
    </main>
  );
}
