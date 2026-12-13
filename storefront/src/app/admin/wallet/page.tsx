"use client";

import OwlLoader from "@/components/owl-loader";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type Request = {
  id: string;
  user_id: string;
  request_type: string;
  amount_mmk: number;
  payment_method: string;
  reference_number: string | null;
  proof_path: string | null;
  status: string;
  admin_note: string | null;
  created_at: string;
  reviewed_at: string | null;
};

type Profile = {
  id: string;
  full_name: string | null;
  phone: string | null;
  username: string | null;
};

const money = (n: number) => `${Number(n || 0).toLocaleString("en-US")} ကျပ်`;

export default function AdminWalletPage() {
  const [requests, setRequests] = useState<Request[]>([]);
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const [proofs, setProofs] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState("pending");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setMessage("");

    const { data, error } = await supabase
      .from("wallet_requests")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200);

    if (error) {
      setMessage(error.message);
      setLoading(false);
      return;
    }

    const rows = (data || []) as Request[];
    setRequests(rows);

    const userIds = [...new Set(rows.map((r) => r.user_id))];

    if (userIds.length) {
      const { data: people, error: profileError } = await supabase
        .from("profiles")
        .select("id,full_name,phone,username")
        .in("id", userIds);

      if (profileError) setMessage(profileError.message);

      const map: Record<string, Profile> = {};
      (people || []).forEach((p) => {
        map[p.id] = p as Profile;
      });
      setProfiles(map);
    }

    const proofMap: Record<string, string> = {};
    for (const request of rows) {
      if (!request.proof_path) continue;

      const { data: signed, error: proofError } = await supabase.storage
        .from("wallet-proofs")
        .createSignedUrl(request.proof_path, 300);

      if (signed?.signedUrl) proofMap[request.id] = signed.signedUrl;
      if (proofError) console.error(proofError.message);
    }

    setProofs(proofMap);
    setLoading(false);
  }, []);

  useEffect(() => {
    const refreshFromRealtime = () => { void loadRequests(); };
    window.addEventListener("pyinsara:data-changed", refreshFromRealtime);
    return () => window.removeEventListener("pyinsara:data-changed", refreshFromRealtime);
  }, [loadRequests]);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  async function review(request: Request, approve: boolean) {
    const action = approve ? "Approve" : "Reject";
    const confirmed = window.confirm(
      `${request.request_type === "topup" ? "ငွေသွင်း" : "ငွေထုတ်"} ${money(request.amount_mmk)} ကို ${action} လုပ်မှာ သေချာပါသလား။`
    );
    if (!confirmed) return;

    setBusy(request.id);
    setMessage("");

    const { data, error } = await supabase.rpc("review_wallet_request", {
      p_request_id: request.id,
      p_approve: approve,
      p_admin_note: notes[request.id]?.trim() || null,
    });

    if (error) {
      setMessage(error.message);
    } else if (data?.success) {
      setMessage(
        `${approve ? "Approve" : "Reject"} လုပ်ပြီးပါပြီ။ Wallet လက်ကျန် ${money(data.balance_mmk)}`
      );
      await loadRequests();
    } else {
      setMessage("တောင်းဆိုမှုကို အတည်ပြုမရပါ။");
    }

    setBusy("");
  }

  const filtered =
    filter === "all"
      ? requests
      : requests.filter((r) => r.status === filter);

  const pendingCount = requests.filter((r) => r.status === "pending").length;

  return (
    <main className="min-h-screen bg-[#f7f1e8] px-4 py-6 text-[#302326]">
      <div className="mx-auto max-w-5xl">
        <a href="/admin" className="text-sm font-semibold text-[#791e30]">
          ← Admin Dashboard
        </a>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-[#791e30]">
              Wallet စီမံခန့်ခွဲမှု
            </h1>
            <p className="mt-1 text-sm text-stone-600">
              ငွေသွင်း၊ ငွေထုတ် တောင်းဆိုမှုများ
            </p>
          </div>
          <button
            onClick={loadRequests}
            className="rounded-xl border border-[#b99558] px-4 py-2 text-sm font-semibold"
          >
            ပြန်လည်ရယူရန်
          </button>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-white p-4">
            <p className="text-xs text-stone-500">စစ်ဆေးရန်ကျန်</p>
            <p className="mt-1 text-2xl font-bold text-[#791e30]">
              {pendingCount}
            </p>
          </div>
          <div className="rounded-2xl bg-white p-4">
            <p className="text-xs text-stone-500">တောင်းဆိုမှုစုစုပေါင်း</p>
            <p className="mt-1 text-2xl font-bold text-[#791e30]">
              {requests.length}
            </p>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          {[
            ["pending", "စစ်ဆေးရန်"],
            ["approved", "အတည်ပြုပြီး"],
            ["rejected", "ပယ်ချပြီး"],
            ["all", "အားလုံး"],
          ].map(([value, label]) => (
            <button
              key={value}
              onClick={() => setFilter(value)}
              className={`rounded-full px-4 py-2 text-sm font-semibold ${
                filter === value
                  ? "bg-[#791e30] text-white"
                  : "border border-[#d8c7ad] bg-white"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {message && (
          <p className="mt-4 rounded-xl bg-white p-3 text-sm">{message}</p>
        )}

        {loading ? (
          <OwlLoader className="!min-h-[150px]" />
        ) : filtered.length === 0 ? (
          <p className="py-10 text-center text-stone-500">
            တောင်းဆိုမှု မရှိပါ။
          </p>
        ) : (
          <div className="mt-4 space-y-4">
            {filtered.map((r) => {
              const person = profiles[r.user_id];
              const pending = r.status === "pending";

              return (
                <section
                  key={r.id}
                  className="rounded-2xl border border-[#e5d7c3] bg-white p-4 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-bold ${
                          r.request_type === "topup"
                            ? "bg-green-100 text-green-800"
                            : "bg-orange-100 text-orange-800"
                        }`}
                      >
                        {r.request_type === "topup" ? "ငွေသွင်း" : "ငွေထုတ်"}
                      </span>
                      <p className="mt-3 font-bold text-[#791e30]">
                        {person?.full_name || "အမည်မရှိ"}
                      </p>
                      <p className="text-sm text-stone-500">
                        {person?.username ? `@${person.username} · ` : ""}
                        {person?.phone || "ဖုန်းမရှိ"}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-lg font-bold">{money(r.amount_mmk)}</p>
                      <p className="mt-1 text-xs text-stone-500">
                        {r.status}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 space-y-1 text-sm">
                    <p>နည်းလမ်း - {r.payment_method}</p>
                    <p>Reference - {r.reference_number || "မရှိ"}</p>
                    <p>
                      တောင်းဆိုချိန် -{" "}
                      {new Date(r.created_at).toLocaleString("en-GB")}
                    </p>
                    {r.admin_note && (
                      <p className="text-stone-500">
                        Admin မှတ်ချက် - {r.admin_note}
                      </p>
                    )}
                  </div>

                  {r.proof_path && (
                    <div className="mt-3">
                      {proofs[r.id] ? (
                        <a
                          href={proofs[r.id]}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-block rounded-xl border border-[#b99558] px-4 py-2 text-sm font-semibold text-[#791e30]"
                        >
                          Payment Proof ကြည့်ရန်
                        </a>
                      ) : (
                        <p className="text-xs text-stone-500">
                          Proof ဖိုင် ရယူနေသည် သို့မဟုတ် ဖွင့်မရပါ။
                        </p>
                      )}
                    </div>
                  )}

                  {pending && (
                    <div className="mt-4 border-t border-[#eadfce] pt-4">
                      <textarea
                        value={notes[r.id] || ""}
                        onChange={(e) =>
                          setNotes((old) => ({
                            ...old,
                            [r.id]: e.target.value,
                          }))
                        }
                        placeholder="Admin မှတ်ချက် (မဖြည့်လည်းရသည်)"
                        rows={2}
                        className="w-full rounded-xl border p-3 text-sm"
                      />
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          disabled={busy === r.id}
                          onClick={() => review(r, true)}
                          className="rounded-xl bg-[#791e30] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50"
                        >
                          Approve
                        </button>
                        <button
                          disabled={busy === r.id}
                          onClick={() => review(r, false)}
                          className="rounded-xl border border-red-300 px-5 py-3 text-sm font-semibold text-red-700 disabled:opacity-50"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  )}

                  {!pending && r.reviewed_at && (
                    <p className="mt-3 text-xs text-stone-500">
                      စစ်ဆေးပြီးချိန် -{" "}
                      {new Date(r.reviewed_at).toLocaleString("en-GB")}
                    </p>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
