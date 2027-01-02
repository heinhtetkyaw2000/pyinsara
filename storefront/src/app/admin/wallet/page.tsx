"use client";

import OwlLoader from "@/components/owl-loader";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { triggerPush } from "@/lib/push";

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
  payout_account_name?: string | null;
  payout_account_number?: string | null;
};

type Profile = {
  id: string;
  full_name: string | null;
  phone: string | null;
  username: string | null;
  customer_code?: string | null;
};

type AdjustTarget = {
  id: string;
  full_name: string | null;
  username: string | null;
  customer_code: string | null;
};

const money = (n: number) => `${Number(n || 0).toLocaleString("en-US")} ကျပ်`;

const statusText: Record<string, string> = {
  pending: "စစ်ဆေးဆဲ",
  approved: "အတည်ပြုပြီး",
  rejected: "ငြင်းပယ်ထားသည်",
};

const methodText: Record<string, string> = {
  KPay: "KBZPay",
  KBZPay: "KBZPay",
  WavePay: "WavePay",
  "Bank Transfer": "ဘဏ်ငွေလွှဲ",
};

// RPC မရှိသေးလျှင် (SQL မပြေးရသေးလျှင်) PostgREST က ပြန်ပေးသော အမှား
function isMissingRpc(error: { code?: string; message?: string } | null) {
  if (!error) return false;
  const message = (error.message || "").toLowerCase();
  return (
    error.code === "PGRST202" ||
    message.includes("could not find the function") ||
    message.includes("schema cache")
  );
}

export default function AdminWalletPage() {
  const [requests, setRequests] = useState<Request[]>([]);
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const [proofs, setProofs] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState("pending");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");

  // လက်ကျန်ငွေ ပြင်ဆင်ရန်
  const [adjustSearch, setAdjustSearch] = useState("");
  const [adjustResults, setAdjustResults] = useState<AdjustTarget[]>([]);
  const [adjustTarget, setAdjustTarget] = useState<AdjustTarget | null>(null);
  const [adjustBalance, setAdjustBalance] = useState<number | null>(null);
  const [adjustAmount, setAdjustAmount] = useState("");
  const [adjustReason, setAdjustReason] = useState("");
  const [adjustBusy, setAdjustBusy] = useState(false);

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
        .select("id,full_name,phone,username,customer_code")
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

  // အတည်ပြု/ငြင်းပယ်ပြီးနောက် ဖောက်သည်ထံ အသိပေးချက် ပို့သည်။
  // py_community_notifications ၏ recipient_id/actor_id သာ code တွင်
  // အတည်ပြုနိုင်ပြီး title/body/type ကို tolerant ဖြင့် အရင်စမ်းသည်။
  async function notifyCustomer(request: Request, approve: boolean) {
    try {
      const { data: auth } = await supabase.auth.getUser();
      const actorId = auth.user?.id || null;
      const title = approve
        ? "Wallet တောင်းဆိုမှု အတည်ပြုပြီးပါပြီ"
        : "Wallet တောင်းဆိုမှု ငြင်းပယ်ထားပါသည်";
      const body = `${request.request_type === "topup" ? "ငွေဖြည့်" : "ငွေထုတ်"} ${money(request.amount_mmk)} တောင်းဆိုမှုကို ${
        approve ? "အတည်ပြုပြီးပါပြီ" : "ငြင်းပယ်ထားပါသည်"
      }။${notes[request.id]?.trim() ? ` မှတ်ချက် - ${notes[request.id].trim()}` : ""}`;

      const { error } = await supabase
        .from("py_community_notifications")
        .insert({
          recipient_id: request.user_id,
          actor_id: actorId,
          title,
          body,
          type: "wallet",
        });
      if (error) {
        await supabase.from("py_community_notifications").insert({
          recipient_id: request.user_id,
          actor_id: actorId,
        });
      }
    } catch {
      // အသိပေးချက် မပို့နိုင်သော်လည်း စစ်ဆေးမှုရလဒ်ကို မထိခိုက်စေရ
    }
  }

  async function review(request: Request, approve: boolean) {
    const action = approve ? "အတည်ပြု" : "ငြင်းပယ်";
    const confirmed = window.confirm(
      `${request.request_type === "topup" ? "ငွေသွင်း" : "ငွေထုတ်"} ${money(request.amount_mmk)} ကို ${action}မှာ သေချာပါသလား။`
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
        `${approve ? "အတည်ပြုပြီးပါပြီ" : "ငြင်းပယ်ပြီးပါပြီ"}။ Wallet လက်ကျန် ${money(data.balance_mmk)}`
      );
      await notifyCustomer(request, approve);
      triggerPush({ kind: "wallet-review", requestId: request.id });
      await loadRequests();
    } else {
      setMessage("တောင်းဆိုမှုကို အတည်ပြုမရပါ။");
    }

    setBusy("");
  }

  async function loadAdjustBalance(userId: string) {
    const { data } = await supabase
      .from("wallet_accounts")
      .select("balance_mmk")
      .eq("user_id", userId)
      .maybeSingle();
    setAdjustBalance(Number(data?.balance_mmk || 0));
  }

  async function searchAdjustCustomer() {
    const keyword = adjustSearch.trim().replace(/[,()%_\\]/g, "");
    if (!keyword) {
      setMessage("ဖောက်သည်ကုဒ် သို့မဟုတ် အမည်ကို ထည့်ပါ။");
      return;
    }
    setAdjustBusy(true);
    const { data, error } = await supabase
      .from("profiles")
      .select("id,full_name,username,customer_code")
      .or(`customer_code.ilike.%${keyword}%,full_name.ilike.%${keyword}%`)
      .limit(10);
    setAdjustBusy(false);
    if (error) {
      setMessage("ရှာဖွေ၍ မရပါ။ " + error.message);
      setAdjustResults([]);
    } else {
      setAdjustResults((data || []) as AdjustTarget[]);
      if (!data?.length) setMessage("ဖောက်သည် မတွေ့ပါ။");
    }
  }

  async function pickAdjustTarget(target: AdjustTarget) {
    setAdjustTarget(target);
    setAdjustResults([]);
    setAdjustBalance(null);
    await loadAdjustBalance(target.id);
  }

  async function submitAdjustment() {
    if (!adjustTarget) return;
    const value = Number(adjustAmount);
    if (!Number.isSafeInteger(value) || value === 0) {
      setMessage("ပြင်ဆင်မည့်ငွေပမာဏကို မှန်ကန်စွာ ထည့်ပါ။ (ထည့်ရန် အပေါင်း၊ နှုတ်ရန် အနှုတ်)");
      return;
    }
    if (!adjustReason.trim()) {
      setMessage("အကြောင်းရင်းကို ထည့်ပါ။");
      return;
    }
    const confirmed = window.confirm(
      `${adjustTarget.full_name || adjustTarget.customer_code || ""} ၏ Wallet ကို ${value > 0 ? "+" : ""}${money(value)} ပြင်ဆင်မှာ သေချာပါသလား။`
    );
    if (!confirmed) return;

    setAdjustBusy(true);
    setMessage("");
    const { data, error } = await supabase.rpc("py_wallet_adjust", {
      p_user: adjustTarget.id,
      p_amount: value,
      p_reason: adjustReason.trim(),
    });
    setAdjustBusy(false);

    if (error) {
      setMessage(
        isMissingRpc(error)
          ? "လက်ကျန်ပြင်ဆင်စနစ်ကို မကြာမီ ရရှိနိုင်ပါမည်။ SQL migration ပြေးရန် လိုအပ်ပါသည်။"
          : error.message
      );
      return;
    }
    if (data?.success) {
      setMessage(`ပြင်ဆင်ပြီးပါပြီ။ Wallet လက်ကျန် ${money(data.balance_mmk)}`);
      setAdjustBalance(Number(data.balance_mmk || 0));
      setAdjustAmount("");
      setAdjustReason("");
    } else {
      setMessage("ပြင်ဆင်၍ မရပါ။ ထပ်ကြိုးစားပါ။");
    }
  }

  const filtered =
    filter === "all"
      ? requests
      : requests.filter((r) => r.status === filter);

  const pendingCount = requests.filter((r) => r.status === "pending").length;

  return (
    <main className="min-h-screen bg-[#faf7f1] px-3 sm:px-4 py-5 sm:py-6 text-[#302326]">
      <div className="mx-auto max-w-5xl">
        <a href="/admin" className="text-sm font-semibold text-[#791e30]">
          ← စီမံခန့်ခွဲမှု ပင်မစာမျက်နှာ
        </a>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[1.75rem] bg-gradient-to-br from-[#541522] via-[#791e30] to-[#9e3943] p-5 sm:p-6 text-white shadow-lg shadow-[#541522]/20">
          <div>
            <h1 className="text-xl sm:text-2xl font-black">
              Wallet <span className="text-[#e2c17d]">စီမံခန့်ခွဲမှု</span>
            </h1>
            <p className="mt-1 text-sm text-white/70">
              ငွေသွင်း၊ ငွေထုတ် တောင်းဆိုမှုများ
            </p>
          </div>
          <button
            onClick={loadRequests}
            className="rounded-xl border border-[#e2c17d]/60 bg-white/10 px-4 py-2.5 text-sm font-bold text-[#f0d79b] backdrop-blur transition hover:bg-white/20 active:scale-[.98]"
          >
            ပြန်လည်ရယူရန်
          </button>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3">
          <div className="rounded-[1.5rem] border border-[#eee5d6] bg-white p-4 sm:p-5 shadow-sm shadow-[#541522]/5">
            <p className="text-xs text-stone-500">စစ်ဆေးရန်ကျန်</p>
            <p className="mt-1 text-2xl sm:text-3xl font-black text-[#791e30] tabular-nums">
              {pendingCount}
            </p>
          </div>
          <div className="rounded-[1.5rem] border border-[#eee5d6] bg-white p-4 sm:p-5 shadow-sm shadow-[#541522]/5">
            <p className="text-xs text-stone-500">တောင်းဆိုမှုစုစုပေါင်း</p>
            <p className="mt-1 text-2xl sm:text-3xl font-black text-[#791e30] tabular-nums">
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
              className={`rounded-full px-4 py-2 text-sm font-semibold transition active:scale-[.97] ${
                filter === value
                  ? "bg-[#791e30] text-white shadow-md shadow-[#791e30]/25"
                  : "border border-[#d8c7ad] bg-white hover:border-[#e2c17d]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <section className="mt-5 rounded-[1.75rem] border border-[#e5d7c3] bg-white p-4 sm:p-5 shadow-sm shadow-[#541522]/5">
          <h2 className="font-bold text-[#791e30]">လက်ကျန်ငွေ ပြင်ဆင်ရန်</h2>
          <p className="mt-1 text-xs text-stone-500">
            ဖောက်သည်ကုဒ် သို့မဟုတ် အမည်ဖြင့် ရှာပြီး ငွေထည့်/နှုတ် ပြင်ဆင်နိုင်သည်။
          </p>
          <div className="mt-3 flex gap-2">
            <input
              value={adjustSearch}
              onChange={(e) => setAdjustSearch(e.target.value)}
              placeholder="ဖောက်သည်ကုဒ် / အမည်"
              className="min-w-0 flex-1 rounded-xl border border-[#e9dfd0] bg-[#fcfaf6] p-3 text-sm outline-none transition focus:border-[#b58b4a] focus:ring-2 focus:ring-[#e2c17d]/40"
            />
            <button
              disabled={adjustBusy}
              onClick={searchAdjustCustomer}
              className="shrink-0 rounded-xl bg-[#791e30] px-4 text-sm font-bold text-white shadow-md shadow-[#791e30]/20 transition hover:brightness-110 active:scale-[.98] disabled:opacity-50"
            >
              ရှာရန်
            </button>
          </div>

          {adjustResults.length > 0 && (
            <div className="mt-3 space-y-2">
              {adjustResults.map((person) => (
                <button
                  key={person.id}
                  onClick={() => pickAdjustTarget(person)}
                  className="block w-full rounded-xl border border-[#eadfce] bg-[#fffaf0] p-3 text-left text-sm"
                >
                  <span className="font-bold text-[#791e30]">
                    {person.full_name || "အမည်မရှိ"}
                  </span>{" "}
                  <span className="text-stone-500">
                    {person.customer_code || ""}
                    {person.username ? ` · @${person.username}` : ""}
                  </span>
                </button>
              ))}
            </div>
          )}

          {adjustTarget && (
            <div className="mt-4 space-y-3 border-t border-[#eadfce] pt-4">
              <p className="text-sm">
                <span className="font-bold text-[#791e30]">
                  {adjustTarget.full_name || "အမည်မရှိ"}
                </span>{" "}
                <span className="text-stone-500">
                  {adjustTarget.customer_code || ""} · လက်ကျန်ငွေ{" "}
                  {adjustBalance === null ? "ရယူနေသည်..." : money(adjustBalance)}
                </span>
              </p>
              <input
                type="number"
                step="1"
                value={adjustAmount}
                onChange={(e) => setAdjustAmount(e.target.value)}
                placeholder="ပြင်ဆင်မည့်ပမာဏ (ထည့်ရန် 10000 / နှုတ်ရန် -10000)"
                className="w-full rounded-xl border border-[#e9dfd0] bg-[#fcfaf6] p-3 text-sm outline-none transition focus:border-[#b58b4a] focus:ring-2 focus:ring-[#e2c17d]/40"
              />
              <input
                value={adjustReason}
                onChange={(e) => setAdjustReason(e.target.value)}
                placeholder="အကြောင်းရင်း (မဖြစ်မနေ)"
                className="w-full rounded-xl border border-[#e9dfd0] bg-[#fcfaf6] p-3 text-sm outline-none transition focus:border-[#b58b4a] focus:ring-2 focus:ring-[#e2c17d]/40"
              />
              <button
                disabled={adjustBusy}
                onClick={submitAdjustment}
                className="flex-1 sm:flex-none rounded-xl bg-gradient-to-r from-[#791e30] to-[#9a3540] px-5 py-3 text-sm font-bold text-white shadow-md shadow-[#791e30]/25 transition hover:brightness-110 active:scale-[.98] disabled:opacity-50"
              >
                {adjustBusy ? "ပြင်ဆင်နေသည်..." : "ပြင်ဆင်ရန်"}
              </button>
            </div>
          )}
        </section>

        {message && (
          <p className="mt-4 rounded-2xl border border-[#e2c17d]/70 bg-[#fff8ea] p-4 text-sm leading-6 text-[#6b4e12] shadow-sm">{message}</p>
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
                  className="rounded-[1.75rem] border border-[#e5d7c3] bg-white p-4 sm:p-5 shadow-sm shadow-[#541522]/5"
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
                        {person?.customer_code ? `${person.customer_code} · ` : ""}
                        {person?.username ? `@${person.username} · ` : ""}
                        {person?.phone || "ဖုန်းမရှိ"}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-lg font-black text-[#791e30] tabular-nums whitespace-nowrap">{money(r.amount_mmk)}</p>
                      <p className="mt-1 text-xs text-stone-500">
                        {statusText[r.status] || r.status}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 space-y-1 text-sm">
                    <p>နည်းလမ်း - {methodText[r.payment_method] || r.payment_method}</p>
                    {(r.payout_account_name || r.payout_account_number) && (
                      <p>
                        ငွေလက်ခံမည့်သူ - {r.payout_account_name || "-"} /{" "}
                        {r.payout_account_number || "-"}
                      </p>
                    )}
                    <p>ရည်ညွှန်းနံပါတ် - {r.reference_number || "မရှိ"}</p>
                    <p>
                      တောင်းဆိုချိန် -{" "}
                      {new Date(r.created_at).toLocaleString("en-GB")}
                    </p>
                    {r.admin_note && (
                      <p className="text-stone-500">
                        စီမံခန့်ခွဲသူ မှတ်ချက် - {r.admin_note}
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
                          ငွေလွှဲအထောက်အထား ကြည့်ရန်
                        </a>
                      ) : (
                        <p className="text-xs text-stone-500">
                          အထောက်အထားဖိုင် ရယူနေသည် သို့မဟုတ် ဖွင့်မရပါ။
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
                        placeholder="စီမံခန့်ခွဲသူ မှတ်ချက် (မဖြည့်လည်းရသည်)"
                        rows={2}
                        className="w-full rounded-xl border border-[#e9dfd0] bg-[#fcfaf6] p-3 text-sm outline-none transition focus:border-[#b58b4a] focus:ring-2 focus:ring-[#e2c17d]/40"
                      />
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          disabled={busy === r.id}
                          onClick={() => review(r, true)}
                          className="w-full sm:w-auto rounded-xl bg-gradient-to-r from-[#791e30] to-[#9a3540] px-5 py-3 text-sm font-bold text-white shadow-md shadow-[#791e30]/25 transition hover:brightness-110 active:scale-[.98] disabled:opacity-50"
                        >
                          အတည်ပြုရန်
                        </button>
                        <button
                          disabled={busy === r.id}
                          onClick={() => review(r, false)}
                          className="flex-1 sm:flex-none rounded-xl border border-red-300 bg-red-50 px-5 py-3 text-sm font-bold text-red-700 transition hover:bg-red-100 active:scale-[.98] disabled:opacity-50"
                        >
                          ငြင်းပယ်ရန်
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
