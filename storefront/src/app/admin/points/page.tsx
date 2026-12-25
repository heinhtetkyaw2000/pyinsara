"use client";

import OwlLoader from "@/components/owl-loader";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type Customer = {
  id: string;
  full_name: string | null;
  username: string | null;
  phone: string | null;
};

type PointAccount = {
  user_id: string;
  balance: number;
  debt_points: number;
};

type PointTransaction = {
  id: string;
  user_id: string;
  transaction_type: string;
  points: number;
  description: string | null;
  created_at: string;
};

const formatNumber = (value: number) =>
  new Intl.NumberFormat("en-US").format(value || 0);

export default function AdminPointsPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [accounts, setAccounts] = useState<PointAccount[]>([]);
  const [transactions, setTransactions] = useState<PointTransaction[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [search, setSearch] = useState("");
  const [points, setPoints] = useState("");
  const [action, setAction] = useState<"add" | "deduct">("add");
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [coinPercent, setCoinPercent] = useState("5");
  const [rateLoading, setRateLoading] = useState(true);
  const [rateSaving, setRateSaving] = useState(false);

  const loadCoinRate = useCallback(async () => {
    setRateLoading(true);
    const { data, error } = await supabase
      .from("point_settings")
      .select("points_per_10000")
      .eq("id", 1)
      .single();

    if (!error && data) {
      setCoinPercent((Number(data.points_per_10000) / 100).toString());
    } else if (error) {
      setError(error.message);
    }
    setRateLoading(false);
  }, []);

  const saveCoinRate = async () => {
    setError("");
    setMessage("");
    const percent = Number(coinPercent);

    if (!Number.isFinite(percent) || percent < 0 || percent > 100) {
      setError("ဒင်္ဂါးရရှိနှုန်းကို 0% မှ 100% အတွင်း ထည့်ပါ");
      return;
    }

    setRateSaving(true);
    const { data, error } = await supabase.rpc("admin_update_coin_rate", {
      p_percent: percent,
    });

    if (error) {
      setError(error.message);
    } else {
      setCoinPercent(String(data.percent));
      setMessage(`ဒင်္ဂါးရရှိနှုန်း ${data.percent}% ကို သိမ်းဆည်းပြီးပါပြီ`);
    }
    setRateSaving(false);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");

    const [customerResult, accountResult, historyResult] =
      await Promise.all([
        supabase
          .from("profiles")
          .select("id,full_name,username,phone")
          .order("created_at", { ascending: false }),
        supabase
          .from("customer_points")
          .select("user_id,balance,debt_points"),
        supabase
          .from("point_transactions")
          .select("id,user_id,transaction_type,points,description,created_at")
          .order("created_at", { ascending: false })
          .limit(100),
      ]);

    if (customerResult.error || accountResult.error || historyResult.error) {
      setError(
        customerResult.error?.message ||
        accountResult.error?.message ||
        historyResult.error?.message ||
        "Data ရယူ၍မရပါ"
      );
    } else {
      setCustomers(customerResult.data || []);
      setAccounts(accountResult.data || []);
      setTransactions(historyResult.data || []);
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    const refreshFromRealtime = () => { void loadData(); };
    window.addEventListener("pyinsara:data-changed", refreshFromRealtime);
    return () => window.removeEventListener("pyinsara:data-changed", refreshFromRealtime);
  }, [loadData]);

  useEffect(() => {
    void loadData();
    void loadCoinRate();
  }, [loadData, loadCoinRate]);

  const selectedCustomer = customers.find(
    (customer) => customer.id === selectedId
  );

  const selectedAccount = accounts.find(
    (account) => account.user_id === selectedId
  );

  const filteredCustomers = customers.filter((customer) => {
    const keyword = search.trim().toLowerCase();
    if (!keyword) return true;

    return [
      customer.full_name,
      customer.username,
      customer.phone,
    ].some((value) => value?.toLowerCase().includes(keyword));
  });

  const customerName = (userId: string) => {
    const customer = customers.find((item) => item.id === userId);
    return customer?.full_name || customer?.username || "အမည်မသိ";
  };

  const submitAdjustment = async () => {
    setError("");
    setMessage("");

    const amount = Number(points);

    if (!selectedId) {
      setError("ဖောက်သည်တစ်ဦး ရွေးချယ်ပါ");
      return;
    }

    if (!Number.isSafeInteger(amount) || amount <= 0) {
      setError("ဒင်္ဂါးပမာဏကို အပေါင်းကိန်းပြည့် ထည့်ပါ");
      return;
    }

    setSaving(true);

    const { data, error: rpcError } = await supabase.rpc(
      "admin_adjust_customer_points",
      {
        p_user_id: selectedId,
        p_points: amount,
        p_action: action,
        p_description: description.trim() || null,
      }
    );

    if (rpcError) {
      setError(rpcError.message);
    } else {
      setMessage(
        `ဒင်္ဂါး ${action === "add" ? "ပေါင်းထည့်" : "နုတ်"} ပြီးပါပြီ။ လက်ကျန် ${formatNumber(data.balance)} ဒင်္ဂါး`
      );
      setPoints("");
      setDescription("");
      await loadData();
    }

    setSaving(false);
  };

  const selectedHistory = selectedId
    ? transactions.filter((item) => item.user_id === selectedId)
    : transactions;

  const totalPoints = accounts.reduce(
    (sum, account) => sum + Number(account.balance || 0),
    0
  );

  const totalCustomers = customers.length;

  return (
    <main className="min-h-screen bg-[#F7F1E8] px-4 py-6 text-[#302326] sm:px-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <header>
          <p className="text-xs font-semibold tracking-[0.25em] text-[#B99558]">
            PYINSARA ADMIN
          </p>
          <h1 className="mt-2 text-2xl font-bold">ဒင်္ဂါးစီမံခန့်ခွဲမှု</h1>
          <p className="mt-1 text-sm text-[#806E68]">
            ဖောက်သည်ဒင်္ဂါး စီမံခန့်ခွဲမှု
          </p>
        </header>

        <section className="grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-[#E5D8C8] bg-white p-4">
            <p className="text-xs text-[#806E68]">ဖောက်သည်စုစုပေါင်း</p>
            <p className="mt-2 text-2xl font-bold">
              {formatNumber(totalCustomers)}
            </p>
          </div>
          <div className="rounded-2xl border border-[#E5D8C8] bg-white p-4">
            <p className="text-xs text-[#806E68]">ဒင်္ဂါးလက်ကျန်စုစုပေါင်း</p>
            <p className="mt-2 text-2xl font-bold text-[#791E30]">
              {formatNumber(totalPoints)}
            </p>
          </div>
        </section>

        <section className="rounded-2xl border border-[#E5D8C8] bg-white p-4 sm:p-5">
          <h2 className="text-lg font-bold">ဒင်္ဂါးရရှိနှုန်း သတ်မှတ်ရန်</h2>
          <p className="mt-1 text-sm text-[#806E68]">
            ဝယ်ယူသည့် ကုန်ပစ္စည်းတန်ဖိုးအပေါ် မူတည်ပြီး ဒင်္ဂါးရရှိမည့် ရာခိုင်နှုန်း
          </p>

          <div className="mt-4 rounded-xl bg-[#F7F1E8] p-4">
            <p className="text-sm text-[#806E68]">လက်ရှိသတ်မှတ်နှုန်း</p>
            <p className="mt-1 text-3xl font-bold text-[#791E30]">
              {rateLoading ? "..." : `${coinPercent}%`}
            </p>
            <p className="mt-1 text-xs text-[#806E68]">
              ကုန်ပစ္စည်းဖိုး ၁၀,၀၀၀ ကျပ်လျှင် ဒင်္ဂါး {formatNumber(Number(coinPercent) * 100)} ရရှိမည်
            </p>
          </div>

          <div className="mt-4 grid grid-cols-5 gap-2">
            {["1", "2", "3", "5", "10"].map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setCoinPercent(value)}
                className={`rounded-xl py-3 text-sm font-bold ${
                  coinPercent === value
                    ? "bg-[#791E30] text-white"
                    : "bg-[#F7F1E8] text-[#791E30]"
                }`}
              >
                {value}%
              </button>
            ))}
          </div>

          <label className="mt-4 block text-sm font-medium">
            ကိုယ်တိုင် ရာခိုင်နှုန်းထည့်ရန် (%)
          </label>
          <input
            type="number"
            min="0"
            max="100"
            step="0.01"
            value={coinPercent}
            onChange={(event) => setCoinPercent(event.target.value)}
            className="mt-2 w-full rounded-xl border border-[#E5D8C8] px-4 py-3 text-sm"
            placeholder="ဥပမာ - 3"
          />

          <button
            type="button"
            onClick={saveCoinRate}
            disabled={rateSaving || rateLoading}
            className="mt-4 w-full rounded-xl bg-[#791E30] py-3 font-bold text-white disabled:opacity-50"
          >
            {rateSaving ? "သိမ်းဆည်းနေသည်..." : "ဒင်္ဂါးရရှိနှုန်း သိမ်းမည်"}
          </button>
        </section>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {message && (
          <div className="rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-700">
            {message}
          </div>
        )}

        <section className="rounded-2xl border border-[#E5D8C8] bg-white p-4 sm:p-5">
          <h2 className="text-lg font-bold">ဖောက်သည်ရွေးချယ်ရန်</h2>
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="အမည်၊ Username၊ ဖုန်းနံပါတ် ရှာရန်"
            className="mt-3 w-full rounded-xl border border-[#E5D8C8] bg-[#FFFCF8] px-4 py-3 text-sm outline-none focus:border-[#B99558]"
          />

          <select
            value={selectedId}
            onChange={(event) => setSelectedId(event.target.value)}
            className="mt-3 w-full rounded-xl border border-[#E5D8C8] bg-white px-4 py-3 text-sm"
          >
            <option value="">ဖောက်သည်ရွေးပါ</option>
            {filteredCustomers.map((customer) => (
              <option key={customer.id} value={customer.id}>
                {customer.full_name || customer.username || "အမည်မသိ"}
                {customer.phone ? ` - ${customer.phone}` : ""}
              </option>
            ))}
          </select>

          {selectedCustomer && (
            <div className="mt-4 rounded-xl bg-[#F7F1E8] p-4">
              <p className="font-semibold">
                {selectedCustomer.full_name || "အမည်မရှိ"}
              </p>
              <p className="mt-1 text-sm text-[#806E68]">
                @{selectedCustomer.username || "username မရှိ"}
                {selectedCustomer.phone ? ` · ${selectedCustomer.phone}` : ""}
              </p>
              <p className="mt-3 text-sm">လက်ရှိဒင်္ဂါး</p>
              <p className="text-2xl font-bold text-[#791E30]">
                {formatNumber(Number(selectedAccount?.balance || 0))}
              </p>
              <p className="mt-1 text-xs text-[#806E68]">
                ဒင်္ဂါးအကြွေး: {formatNumber(Number(selectedAccount?.debt_points || 0))}
              </p>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-[#E5D8C8] bg-white p-4 sm:p-5">
          <h2 className="text-lg font-bold">ဒင်္ဂါးပြင်ဆင်ရန်</h2>

          <div className="mt-4 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setAction("add")}
              className={`rounded-xl py-3 text-sm font-bold ${
                action === "add"
                  ? "bg-[#791E30] text-white"
                  : "bg-[#F7F1E8] text-[#791E30]"
              }`}
            >
              + ဒင်္ဂါးထည့်ရန်
            </button>
            <button
              type="button"
              onClick={() => setAction("deduct")}
              className={`rounded-xl py-3 text-sm font-bold ${
                action === "deduct"
                  ? "bg-[#791E30] text-white"
                  : "bg-[#F7F1E8] text-[#791E30]"
              }`}
            >
              − ဒင်္ဂါးနုတ်ရန်
            </button>
          </div>

          <label className="mt-4 block text-sm font-medium">ဒင်္ဂါးပမာဏ</label>
          <input
            type="number"
            min="1"
            step="1"
            value={points}
            onChange={(event) => setPoints(event.target.value)}
            placeholder="ဥပမာ - 100"
            className="mt-2 w-full rounded-xl border border-[#E5D8C8] px-4 py-3 text-sm"
          />

          <label className="mt-4 block text-sm font-medium">မှတ်ချက်</label>
          <input
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="ဘာကြောင့် ဒင်္ဂါးပြင်ဆင်သလဲ"
            className="mt-2 w-full rounded-xl border border-[#E5D8C8] px-4 py-3 text-sm"
          />

          <button
            type="button"
            onClick={submitAdjustment}
            disabled={saving || !selectedId}
            className="mt-4 w-full rounded-xl bg-[#791E30] py-3 font-bold text-white disabled:opacity-50"
          >
            {saving ? "လုပ်ဆောင်နေသည်..." : action === "add" ? "ဒင်္ဂါးထည့်မည်" : "ဒင်္ဂါးနုတ်မည်"}
          </button>
        </section>

        <section className="rounded-2xl border border-[#E5D8C8] bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold">ဒင်္ဂါးမှတ်တမ်း</h2>
            <button
              type="button"
              onClick={loadData}
              disabled={loading}
              className="rounded-lg border border-[#B99558] px-3 py-2 text-xs font-semibold text-[#791E30]"
            >
              ပြန်လည်ရယူရန်
            </button>
          </div>

          {selectedId && (
            <p className="mt-2 text-xs text-[#806E68]">
              {customerName(selectedId)} ၏ မှတ်တမ်း
            </p>
          )}

          {loading ? (
            <OwlLoader className="!min-h-[150px]" />
          ) : selectedHistory.length === 0 ? (
            <p className="py-8 text-center text-sm text-[#806E68]">
              ဒင်္ဂါးမှတ်တမ်း မရှိသေးပါ
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {selectedHistory.map((item) => (
                <div
                  key={item.id}
                  className="flex items-start justify-between gap-3 border-b border-[#F0E8DE] pb-3 last:border-0"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">
                      {customerName(item.user_id)}
                    </p>
                    <p className="mt-1 break-words text-xs text-[#806E68]">
                      {item.description || item.transaction_type}
                    </p>
                    <p className="mt-1 text-[11px] text-[#9A8980]">
                      {new Date(item.created_at).toLocaleString("en-GB")}
                    </p>
                  </div>
                  <p
                    className={`shrink-0 font-bold ${
                      Number(item.points) >= 0
                        ? "text-green-700"
                        : "text-red-700"
                    }`}
                  >
                    {Number(item.points) > 0 ? "+" : ""}
                    {formatNumber(Number(item.points))}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
