"use client";

import OwlLoader from "@/components/owl-loader";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type Customer = {
  id: string;
  full_name: string | null;
  phone: string | null;
  address: string | null;
  township: string | null;
  city: string | null;
  username: string | null;
  created_at: string;
  points: number;
  wallet: number;
  orders: number;
  spent: number;
};

const money = (n: number) =>
  `${Number(n || 0).toLocaleString("en-US")} ကျပ်`;

export default function AdminCustomersPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [selected, setSelected] = useState<Customer | null>(null);

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    setMessage("");

    const [profilesResult, pointsResult, walletsResult, ordersResult] =
      await Promise.all([
        supabase
          .from("profiles")
          .select("id,full_name,phone,address,township,city,username,created_at")
          .order("created_at", { ascending: false }),
        supabase.from("customer_points").select("user_id,balance"),
        supabase.from("wallet_accounts").select("user_id,balance_mmk"),
        supabase
          .from("orders")
          .select("customer_id,total_mmk,payment_status,status"),
      ]);

    const error =
      profilesResult.error ||
      pointsResult.error ||
      walletsResult.error ||
      ordersResult.error;

    if (error) {
      setMessage(error.message);
      setLoading(false);
      return;
    }

    const pointsMap = new Map<string, number>();
    const walletMap = new Map<string, number>();
    const orderMap = new Map<string, { count: number; spent: number }>();

    (pointsResult.data || []).forEach((row) => {
      pointsMap.set(row.user_id, Number(row.balance || 0));
    });

    (walletsResult.data || []).forEach((row) => {
      walletMap.set(row.user_id, Number(row.balance_mmk || 0));
    });

    (ordersResult.data || []).forEach((row) => {
      if (!row.customer_id) return;
      const previous = orderMap.get(row.customer_id) || {
        count: 0,
        spent: 0,
      };
      previous.count += 1;
      if (
        row.payment_status === "paid" &&
        row.status !== "cancelled"
      ) {
        previous.spent += Number(row.total_mmk || 0);
      }
      orderMap.set(row.customer_id, previous);
    });

    const result: Customer[] = (profilesResult.data || []).map((p) => {
      const order = orderMap.get(p.id);
      return {
        ...p,
        points: pointsMap.get(p.id) || 0,
        wallet: walletMap.get(p.id) || 0,
        orders: order?.count || 0,
        spent: order?.spent || 0,
      };
    });

    setCustomers(result);
    setLoading(false);
  }, []);

  useEffect(() => {
    const refreshFromRealtime = () => { void loadCustomers(); };
    window.addEventListener("pyinsara:data-changed", refreshFromRealtime);
    return () => window.removeEventListener("pyinsara:data-changed", refreshFromRealtime);
  }, [loadCustomers]);

  useEffect(() => {
    loadCustomers();
  }, [loadCustomers]);

  const filtered = customers.filter((c) =>
    [
      c.full_name,
      c.username,
      c.phone,
      c.address,
      c.township,
      c.city,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase()
      .includes(search.toLowerCase())
  );

  return (
    <main className="min-h-screen bg-[#f7f1e8] px-4 py-6 text-[#302326]">
      <div className="mx-auto max-w-5xl">
        <a href="/admin" className="text-sm font-semibold text-[#791e30]">
          ← Admin Dashboard
        </a>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-[#791e30]">
              ဖောက်သည်စီမံခန့်ခွဲမှု
            </h1>
            <p className="mt-1 text-sm text-stone-600">
              ဖောက်သည်စာရင်း၊ Points နှင့် Wallet
            </p>
          </div>
          <button
            onClick={loadCustomers}
            className="rounded-xl border border-[#b99558] px-4 py-2 text-sm font-semibold"
          >
            ပြန်လည်ရယူရန်
          </button>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="rounded-2xl bg-white p-4">
            <p className="text-xs text-stone-500">ဖောက်သည်စုစုပေါင်း</p>
            <p className="mt-1 text-2xl font-bold text-[#791e30]">
              {customers.length.toLocaleString()}
            </p>
          </div>
          <div className="rounded-2xl bg-white p-4">
            <p className="text-xs text-stone-500">အော်ဒါရှိသူ</p>
            <p className="mt-1 text-2xl font-bold text-[#791e30]">
              {customers.filter((c) => c.orders > 0).length.toLocaleString()}
            </p>
          </div>
          <div className="col-span-2 rounded-2xl bg-white p-4 sm:col-span-1">
            <p className="text-xs text-stone-500">Wallet စုစုပေါင်းလက်ကျန်</p>
            <p className="mt-1 text-xl font-bold text-[#791e30]">
              {money(customers.reduce((sum, c) => sum + c.wallet, 0))}
            </p>
          </div>
        </div>

        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="အမည်၊ Username၊ ဖုန်း၊ လိပ်စာဖြင့် ရှာရန်"
          className="mt-5 w-full rounded-xl border border-[#d8c7ad] bg-white p-3 text-sm"
        />

        {message && (
          <p className="mt-4 rounded-xl bg-white p-3 text-sm text-red-700">
            {message}
          </p>
        )}

        {loading ? (
          <OwlLoader className="!min-h-[150px]" />
        ) : filtered.length === 0 ? (
          <p className="py-10 text-center text-stone-500">
            ဖောက်သည်မတွေ့ပါ။
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {filtered.map((c) => (
              <section
                key={c.id}
                className="rounded-2xl border border-[#e5d7c3] bg-white p-4 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-bold text-[#791e30]">
                      {c.full_name || "အမည်မရှိ"}
                    </p>
                    {c.username && (
                      <p className="text-sm text-stone-500">@{c.username}</p>
                    )}
                    <p className="mt-1 text-sm">{c.phone || "ဖုန်းမရှိ"}</p>
                    <p className="mt-1 text-sm text-stone-600">
                      {[c.address, c.township, c.city]
                        .filter(Boolean)
                        .join(", ") || "လိပ်စာမရှိ"}
                    </p>
                  </div>
                  <p className="text-xs text-stone-500">
                    {new Date(c.created_at).toLocaleDateString("en-GB")}
                  </p>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div className="rounded-xl bg-[#f7f1e8] p-3">
                    <p className="text-xs text-stone-500">Points</p>
                    <p className="mt-1 font-bold">{c.points.toLocaleString()}</p>
                  </div>
                  <div className="rounded-xl bg-[#f7f1e8] p-3">
                    <p className="text-xs text-stone-500">Wallet</p>
                    <p className="mt-1 text-sm font-bold">{money(c.wallet)}</p>
                  </div>
                  <div className="rounded-xl bg-[#f7f1e8] p-3">
                    <p className="text-xs text-stone-500">အော်ဒါ</p>
                    <p className="mt-1 font-bold">{c.orders}</p>
                  </div>
                  <div className="rounded-xl bg-[#f7f1e8] p-3">
                    <p className="text-xs text-stone-500">Paid စုစုပေါင်း</p>
                    <p className="mt-1 text-sm font-bold">{money(c.spent)}</p>
                  </div>
                </div>

                <button
                  onClick={() => setSelected(c)}
                  className="mt-3 rounded-xl bg-[#791e30] px-4 py-2 text-sm font-semibold text-white"
                >
                  အသေးစိတ်ကြည့်ရန်
                </button>
              </section>
            ))}
          </div>
        )}

        {selected && (
          <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 p-4">
            <div className="mx-auto my-8 max-w-md rounded-2xl bg-[#fffdf9] p-5 shadow-xl">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-[#791e30]">
                  ဖောက်သည်အသေးစိတ်
                </h2>
                <button
                  onClick={() => setSelected(null)}
                  className="text-xl"
                  aria-label="ပိတ်ရန်"
                >
                  ✕
                </button>
              </div>
              <div className="mt-4 space-y-3 text-sm">
                <p><b>အမည်:</b> {selected.full_name || "မရှိ"}</p>
                <p><b>Username:</b> {selected.username || "မရှိ"}</p>
                <p><b>ဖုန်း:</b> {selected.phone || "မရှိ"}</p>
                <p><b>လိပ်စာ:</b> {selected.address || "မရှိ"}</p>
                <p><b>မြို့နယ်:</b> {selected.township || "မရှိ"}</p>
                <p><b>မြို့:</b> {selected.city || "မရှိ"}</p>
                <p><b>Points:</b> {selected.points.toLocaleString()}</p>
                <p><b>Wallet:</b> {money(selected.wallet)}</p>
                <p><b>အော်ဒါအရေအတွက်:</b> {selected.orders}</p>
                <p><b>Paid အော်ဒါစုစုပေါင်း:</b> {money(selected.spent)}</p>
                <p>
                  <b>စာရင်းဝင်သည့်နေ့:</b>{" "}
                  {new Date(selected.created_at).toLocaleDateString("en-GB")}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
