"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import OwlLoader from "@/components/owl-loader";

type Request = {
  id: string;
  request_type: string;
  amount_mmk: number;
  payment_method: string;
  status: string;
  created_at: string;
  admin_note: string | null;
};

type Transaction = {
  id: string;
  transaction_type: string;
  amount_mmk: number;
  balance_after_mmk: number;
  description: string | null;
  created_at: string;
};

const money = (n: number) =>
  new Intl.NumberFormat("en-US").format(Number(n || 0)) + " MMK";

const statusText: Record<string, string> = {
  pending: "စစ်ဆေးဆဲ",
  approved: "အတည်ပြုပြီး",
  rejected: "ငြင်းပယ်ထားသည်",
};

export default function WalletPage() {
  const [user, setUser] = useState<any>(null);
  const [balance, setBalance] = useState(0);
  const [requests, setRequests] = useState<Request[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [type, setType] = useState<"topup" | "withdraw">("topup");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("KPay");
  const [reference, setReference] = useState("");
  const [proof, setProof] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState("");
  const [tab, setTab] = useState("history");

  async function loadWallet(uid: string) {
    const [accountResult, requestResult, transactionResult] = await Promise.all([
      supabase.from("wallet_accounts").select("balance_mmk").eq("user_id", uid).maybeSingle(),
      supabase.from("wallet_requests").select("*").eq("user_id", uid).order("created_at", { ascending: false }).limit(30),
      supabase.from("wallet_transactions").select("*").eq("user_id", uid).order("created_at", { ascending: false }).limit(30),
    ]);

    if (accountResult.error) setNotice(accountResult.error.message);
    setBalance(Number(accountResult.data?.balance_mmk || 0));
    setRequests(requestResult.data || []);
    setTransactions(transactionResult.data || []);
  }

  useEffect(() => {
    async function init() {
      const { data } = await supabase.auth.getUser();
      if (data.user) {
        setUser(data.user);
        await loadWallet(data.user.id);
      }
      setLoading(false);
    }
    init();
  }, []);

  async function submitRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;

    const value = Number(amount);
    if (!Number.isSafeInteger(value) || value <= 0) {
      setNotice("ငွေပမာဏကို မှန်ကန်စွာ ထည့်ပါ။");
      return;
    }

    if (type === "withdraw" && value > balance) {
      setNotice("Wallet လက်ကျန်ငွေ မလုံလောက်ပါ။");
      return;
    }

    if (type === "topup" && !proof) {
      setNotice("ငွေလွှဲအထောက်အထား ပုံတင်ပေးပါ။");
      return;
    }

    setSubmitting(true);
    setNotice("");

    let proofPath: string | null = null;

    if (proof && type === "topup") {
      if (!["image/jpeg", "image/png", "image/webp"].includes(proof.type) || proof.size > 5 * 1024 * 1024) {
        setNotice("JPG, PNG, WebP ပုံသာရပြီး 5MB အောက် ဖြစ်ရပါမယ်။");
        setSubmitting(false);
        return;
      }

      const ext = proof.name.split(".").pop() || "jpg";
      proofPath = `${user.id}/${crypto.randomUUID()}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from("wallet-proofs")
        .upload(proofPath, proof, { contentType: proof.type });

      if (uploadError) {
        setNotice(uploadError.message);
        setSubmitting(false);
        return;
      }
    }

    const { error } = await supabase.from("wallet_requests").insert({
      user_id: user.id,
      request_type: type,
      amount_mmk: value,
      payment_method: method,
      reference_number: reference.trim() || null,
      proof_path: proofPath,
      status: "pending",
    });

    if (error) {
      if (proofPath) await supabase.storage.from("wallet-proofs").remove([proofPath]);
      setNotice(error.message);
    } else {
      setNotice("Request တင်ပြီးပါပြီ။ Admin စစ်ဆေးပေးပါမည်။");
      setAmount("");
      setReference("");
      setProof(null);
      await loadWallet(user.id);
      setTab("history");
    }

    setSubmitting(false);
  }

  if (loading) {
    return <OwlLoader className="min-h-screen bg-[#faf7f1]" />;
  }

  if (!user) {
    return (
      <main className="min-h-screen grid place-items-center bg-[#faf7f1] p-5">
        <div className="bg-white border border-[#eadbb8] rounded-3xl p-9 text-center max-w-sm w-full shadow-xl">
          <div className="text-5xl text-[#bd9856]">✦</div>
          <h1 className="text-3xl font-black text-[#791e30] mt-4">Pyinsara Wallet</h1>
          <p className="text-gray-500 mt-3">Wallet အသုံးပြုရန် အကောင့်ဝင်ပါ။</p>
          <a href="/login" className="block mt-6 bg-[#791e30] text-white rounded-xl py-3 font-bold">အကောင့်ဝင်ရန်</a>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#f7f4ed] text-[#34282b] pb-24">
      <header className="bg-gradient-to-br from-[#48101e] via-[#751c2f] to-[#9e3943] text-white">
        <div className="max-w-6xl mx-auto px-5 pt-8 pb-12">
          <a href="/" className="text-xs text-[#efd69f] font-bold">← Pyinsara Home</a>
          <div className="mt-8 flex justify-between items-start gap-4">
            <div>
              <div className="text-[10px] tracking-[.35em] text-[#edcf8c]">YOUR MONEY · YOUR CONTROL</div>
              <h1 className="text-3xl sm:text-4xl font-black mt-2">Pyinsara <span className="text-[#edcf8c]">Wallet</span></h1>
              <p className="text-white/65 text-sm mt-2">သင့်ငွေကြေးကို တစ်နေရာတည်းတွင် စီမံခန့်ခွဲပါ။</p>
            </div>
            <div className="w-14 h-14 rounded-2xl bg-white/10 border border-white/20 text-[#f0d18d] text-3xl flex items-center justify-center">♧</div>
          </div>
          <div className="mt-8 max-w-xl rounded-3xl p-6 sm:p-8 border border-[#e9cc8c]/40 bg-gradient-to-br from-[#8b3440] via-[#70202f] to-[#4d1423] shadow-2xl relative overflow-hidden">
            <div className="absolute -right-10 -top-14 w-48 h-48 rounded-full border border-[#edcf8c]/20" />
            <div className="absolute -right-2 -top-6 w-32 h-32 rounded-full border border-[#edcf8c]/20" />
            <div className="relative">
              <div className="flex justify-between items-center">
                <span className="text-xs tracking-[.2em] text-[#efd69f]">AVAILABLE BALANCE</span>
                <span className="text-[#edcf8c] text-2xl">✦</span>
              </div>
              <div className="text-3xl sm:text-4xl font-black mt-5 break-words">{money(balance)}</div>
              <div className="flex justify-between items-end mt-8">
                <div>
                  <div className="text-[10px] text-white/50">WALLET HOLDER</div>
                  <div className="font-bold mt-1">Pyinsara Customer</div>
                </div>
                <div className="text-[#edcf8c] font-black tracking-widest text-sm">PYINSARA</div>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 max-w-xl mt-4">
            <button onClick={() => { setType("topup"); setTab("request"); }} className="rounded-2xl bg-[#edcf8c] text-[#531526] py-4 font-black shadow-lg">＋ ငွေဖြည့်ရန်</button>
            <button onClick={() => { setType("withdraw"); setTab("request"); }} className="rounded-2xl bg-white/10 border border-white/25 text-white py-4 font-bold">↗ ငွေထုတ်ရန်</button>
          </div>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-4 sm:px-5 -mt-5">
        {notice && <div className="mb-4 rounded-2xl bg-amber-50 border border-amber-200 p-4 text-sm text-amber-900">{notice}</div>}

        <nav className="bg-white rounded-2xl border border-[#eee5d6] shadow-lg p-2 flex gap-2">
          <button onClick={() => setTab("history")} className={`flex-1 py-3 rounded-xl text-sm font-bold ${tab === "history" ? "bg-[#791e30] text-white" : "text-gray-500 hover:bg-[#faf5ed]"}`}>မှတ်တမ်း</button>
          <button onClick={() => setTab("request")} className={`flex-1 py-3 rounded-xl text-sm font-bold ${tab === "request" ? "bg-[#791e30] text-white" : "text-gray-500 hover:bg-[#faf5ed]"}`}>ငွေဖြည့် / ထုတ်</button>
        </nav>

        {tab === "request" ? (
          <section className="max-w-2xl mx-auto mt-6 bg-white rounded-3xl border border-[#eee5d6] shadow-sm p-5 sm:p-7">
            <div className="flex gap-2 mb-6">
              <button onClick={() => setType("topup")} className={`flex-1 py-3 rounded-xl font-bold text-sm ${type === "topup" ? "bg-[#791e30] text-white" : "bg-[#f6f1e8] text-gray-500"}`}>＋ ငွေဖြည့်ရန်</button>
              <button onClick={() => setType("withdraw")} className={`flex-1 py-3 rounded-xl font-bold text-sm ${type === "withdraw" ? "bg-[#791e30] text-white" : "bg-[#f6f1e8] text-gray-500"}`}>↗ ငွေထုတ်ရန်</button>
            </div>
            <h2 className="text-xl font-black text-[#791e30]">{type === "topup" ? "Wallet ငွေဖြည့်ရန်" : "Wallet မှ ငွေထုတ်ရန်"}</h2>
            <p className="text-xs text-gray-400 mt-2">{type === "topup" ? "ငွေလွှဲပြီး အထောက်အထားပုံနှင့် Request တင်ပါ။" : "ငွေထုတ်ရန် Request ကို Admin မှ စစ်ဆေးအတည်ပြုပါမည်။"}</p>

            <form onSubmit={submitRequest} className="space-y-5 mt-6">
              <div>
                <label className="block text-sm font-bold mb-2">ငွေပမာဏ (MMK)</label>
                <input type="number" min="1" step="1" required value={amount} onChange={e => setAmount(e.target.value)} placeholder="ဥပမာ - 10000" className="w-full rounded-xl border border-[#e9dfd0] bg-[#fcfaf6] p-4 outline-none focus:border-[#b58b4a]" />
              </div>

              <div>
                <label className="block text-sm font-bold mb-2">{type === "topup" ? "ငွေလွှဲနည်းလမ်း" : "ငွေလက်ခံနည်းလမ်း"}</label>
                <select value={method} onChange={e => setMethod(e.target.value)} className="w-full rounded-xl border border-[#e9dfd0] bg-[#fcfaf6] p-4 outline-none">
                  <option value="KPay">KBZPay</option>
                  <option value="WavePay">WavePay</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-bold mb-2">Reference Number (ရှိပါက)</label>
                <input value={reference} onChange={e => setReference(e.target.value)} placeholder="ငွေလွှဲနံပါတ်" className="w-full rounded-xl border border-[#e9dfd0] bg-[#fcfaf6] p-4 outline-none focus:border-[#b58b4a]" />
              </div>

              {type === "topup" && (
                <div>
                  <label className="block text-sm font-bold mb-2">ငွေလွှဲအထောက်အထား</label>
                  <label className="flex flex-col items-center justify-center border-2 border-dashed border-[#d9c49e] bg-[#fcfaf6] rounded-2xl p-7 cursor-pointer hover:bg-[#f8f1e5]">
                    <span className="text-3xl text-[#a47b40]">⇧</span>
                    <span className="font-bold text-sm text-[#791e30] mt-2">{proof ? proof.name : "ပုံရွေးချယ်ရန်"}</span>
                    <span className="text-xs text-gray-400 mt-1">JPG / PNG / WebP · 5MB အောက်</span>
                    <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={e => setProof(e.target.files?.[0] || null)} />
                  </label>
                  {proof && (
                    <div className="mt-3 rounded-xl border border-[#E5D8C8] bg-white p-3">
                      <img src={URL.createObjectURL(proof)} alt="Wallet ပြေစာ Preview" className="mx-auto max-h-64 w-auto rounded-lg object-contain" />
                      <p className="mt-2 text-center text-xs text-green-700">{proof.name}</p>
                    </div>
                  )}
                </div>
              )}

              <button disabled={submitting} className="w-full rounded-xl bg-gradient-to-r from-[#711b2d] to-[#9a3540] text-white py-4 font-black shadow-lg disabled:opacity-50">{submitting ? "တင်နေသည်..." : "Request တင်မည်  →"}</button>
            </form>
          </section>
        ) : (
          <div className="grid lg:grid-cols-2 gap-5 mt-6">
            <section className="bg-white rounded-3xl border border-[#eee5d6] shadow-sm p-5">
              <div className="flex justify-between items-center mb-5">
                <div>
                  <div className="text-[10px] tracking-widest text-[#b18a4c] font-bold">REQUEST ACTIVITY</div>
                  <h2 className="text-lg font-black text-[#791e30] mt-1">Request မှတ်တမ်း</h2>
                </div>
                <span className="text-2xl text-[#bd9856]">◷</span>
              </div>
              <div className="space-y-3">
                {requests.length === 0 && <p className="text-sm text-gray-400 py-8 text-center">Request မှတ်တမ်း မရှိသေးပါ။</p>}
                {requests.map(r => (
                  <div key={r.id} className="rounded-2xl bg-[#fcfaf6] border border-[#f0e9df] p-4">
                    <div className="flex justify-between gap-3">
                      <div>
                        <div className="font-bold text-sm">{r.request_type === "topup" ? "＋ ငွေဖြည့် Request" : "↗ ငွေထုတ် Request"}</div>
                        <div className="text-xs text-gray-400 mt-1">{r.payment_method} · {new Date(r.created_at).toLocaleDateString()}</div>
                      </div>
                      <div className="text-right">
                        <div className="font-black text-[#791e30]">{money(r.amount_mmk)}</div>
                        <span className={`inline-block text-[10px] mt-2 rounded-full px-3 py-1 font-bold ${r.status === "approved" ? "bg-green-100 text-green-700" : r.status === "rejected" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-700"}`}>{statusText[r.status] || r.status}</span>
                      </div>
                    </div>
                    {r.admin_note && <p className="text-xs text-gray-500 mt-3 border-t pt-2">{r.admin_note}</p>}
                  </div>
                ))}
              </div>
            </section>

            <section className="bg-white rounded-3xl border border-[#eee5d6] shadow-sm p-5">
              <div className="flex justify-between items-center mb-5">
                <div>
                  <div className="text-[10px] tracking-widest text-[#b18a4c] font-bold">WALLET ACTIVITY</div>
                  <h2 className="text-lg font-black text-[#791e30] mt-1">ငွေကြေး လှုပ်ရှားမှု</h2>
                </div>
                <span className="text-2xl text-[#bd9856]">⇄</span>
              </div>
              <div className="space-y-3">
                {transactions.length === 0 && <p className="text-sm text-gray-400 py-8 text-center">Transaction မရှိသေးပါ။</p>}
                {transactions.map(t => {
                  const incoming = ["topup", "refund", "adjustment"].includes(t.transaction_type);
                  return (
                    <div key={t.id} className="rounded-2xl bg-[#fcfaf6] border border-[#f0e9df] p-4 flex justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-bold text-sm truncate">{t.description || t.transaction_type}</div>
                        <div className="text-xs text-gray-400 mt-1">{new Date(t.created_at).toLocaleString()}</div>
                        <div className="text-[10px] text-gray-400 mt-1">လက်ကျန် {money(t.balance_after_mmk)}</div>
                      </div>
                      <div className={`font-black whitespace-nowrap ${incoming ? "text-green-700" : "text-[#a12d3d]"}`}>{incoming ? "+" : "−"}{money(t.amount_mmk)}</div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}
        <p className="text-center text-xs text-gray-400 mt-8">Pyinsara Wallet · Secure Manual Verification</p>
      </div>
    </main>
  );
}
