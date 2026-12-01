"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "../../lib/supabase";

type Settings = {
  id: number;
  points_per_10000: number;
  point_value_mmk: number;
  max_redemption_percent: number;
};

type CustomerPoint = {
  user_id: string;
  balance: number;
  debt_points: number;
  updated_at: string;
};

type Transaction = {
  id: string;
  user_id: string;
  order_id: string | null;
  transaction_type: string;
  points: number;
  description: string | null;
  created_at: string;
  event_key: string | null;
};

const numberFormat = (n: number) => Number(n || 0).toLocaleString("en-US");

export default function PointsPage() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [customers, setCustomers] = useState<CustomerPoint[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    setLoading(true);
    setMessage("");

    const [settingResult, customerResult, transactionResult] =
      await Promise.all([
        supabase.from("point_settings").select("*").limit(1).maybeSingle(),
        supabase
          .from("customer_points")
          .select("user_id,balance,debt_points,updated_at")
          .order("balance", { ascending: false })
          .limit(200),
        supabase
          .from("point_transactions")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(100),
      ]);

    if (settingResult.error) {
      setMessage("Point Settings ဖတ်မရပါ: " + settingResult.error.message);
    } else if (customerResult.error) {
      setMessage("ဖောက်သည်အမှတ်စာရင်း ဖတ်မရပါ: " + customerResult.error.message);
    } else if (transactionResult.error) {
      setMessage("မှတ်တမ်းဖတ်မရပါ: " + transactionResult.error.message);
    }

    setSettings(settingResult.data as Settings | null);
    setCustomers((customerResult.data || []) as CustomerPoint[]);
    setTransactions((transactionResult.data || []) as Transaction[]);
    setLoading(false);
  }

  async function saveSettings() {
    if (!settings) return;

    if (
      settings.points_per_10000 < 0 ||
      settings.point_value_mmk <= 0 ||
      settings.max_redemption_percent < 0 ||
      settings.max_redemption_percent > 100
    ) {
      setMessage("အမှတ်တန်ဖိုးနှင့် ရာခိုင်နှုန်းများကို မှန်ကန်စွာ ဖြည့်ပါ။");
      return;
    }

    setSaving(true);
    setMessage("");

    const { error } = await supabase
      .from("point_settings")
      .update({
        points_per_10000: settings.points_per_10000,
        point_value_mmk: settings.point_value_mmk,
        max_redemption_percent: settings.max_redemption_percent,
        updated_at: new Date().toISOString(),
      })
      .eq("id", settings.id);

    if (error) {
      setMessage("သိမ်းဆည်းမရပါ: " + error.message);
    } else {
      setMessage("Point Settings သိမ်းဆည်းပြီးပါပြီ။");
    }

    setSaving(false);
  }

  const filteredCustomers = customers.filter((customer) =>
    customer.user_id.toLowerCase().includes(search.toLowerCase())
  );

  const totalBalance = customers.reduce(
    (sum, customer) => sum + Number(customer.balance || 0),
    0
  );

  const totalDebt = customers.reduce(
    (sum, customer) => sum + Number(customer.debt_points || 0),
    0
  );

  return (
    <div className="min-h-screen bg-[#fffaf7] text-stone-800">
      <aside className="fixed left-0 top-0 z-20 hidden h-screen w-[245px] flex-col bg-[#8f101c] p-6 text-white md:flex">
        <div className="mb-10">
          <div className="text-2xl font-black text-[#f3cf75]">PYINSARA</div>
          <div className="mt-1 text-sm text-white/70">Admin Management</div>
        </div>
        <nav className="flex flex-col gap-2 text-sm">
          <Link href="/" className="rounded-xl px-4 py-3 hover:bg-white/10">Dashboard</Link>
          <Link href="/products" className="rounded-xl px-4 py-3 hover:bg-white/10">Products</Link>
          <Link href="/categories" className="rounded-xl px-4 py-3 hover:bg-white/10">Categories</Link>
          <Link href="/orders" className="rounded-xl px-4 py-3 hover:bg-white/10">Orders</Link>
          <Link href="/payments" className="rounded-xl px-4 py-3 hover:bg-white/10">Payment Status</Link>
          <Link href="/profit" className="rounded-xl px-4 py-3 hover:bg-white/10">Profit</Link>
          <Link href="/points" className="rounded-xl bg-white/15 px-4 py-3 font-bold text-[#f3cf75]">Point Management</Link>
        </nav>
        <div className="mt-auto text-xs text-white/60">ထွန်းအမှုန့်စုံ · Pyinsara</div>
      </aside>

      <main className="min-h-screen px-4 py-6 md:ml-[245px] md:px-8 md:py-9">
        <div className="mx-auto max-w-6xl">
          <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-[#a17a28]">CUSTOMER REWARDS</p>
              <h1 className="mt-1 text-3xl font-black text-[#8f101c]">Point Management</h1>
              <p className="mt-2 text-sm text-stone-500">ဖောက်သည်အမှတ်နှင့် ဆုလက်ဆောင်စနစ် စီမံခန့်ခွဲရန်</p>
            </div>
            <button
              onClick={loadData}
              className="rounded-xl border border-[#d8bd82] bg-white px-5 py-3 text-sm font-bold text-[#8f101c] shadow-sm"
            >
              ↻ ပြန်စစ်မည်
            </button>
          </div>

          {message && (
            <div className="mb-5 rounded-xl border border-[#eadfc9] bg-white p-4 text-sm text-[#8f101c]">
              {message}
            </div>
          )}

          {loading ? (
            <div className="rounded-2xl bg-white p-12 text-center shadow-sm">
              အချက်အလက်များ ရယူနေပါသည်...
            </div>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-3">
                <Stat title="ဖောက်သည်အမှတ်စာရင်း" value={`${customers.length} ဦး`} note="ဖတ်ယူထားသော ဖောက်သည်များ" />
                <Stat title="စုစုပေါင်းလက်ကျန်အမှတ်" value={numberFormat(totalBalance)} note="Point Balance" />
                <Stat title="စုစုပေါင်းအကြွေးအမှတ်" value={numberFormat(totalDebt)} note="Debt Points" />
              </div>

              <section className="mt-6 rounded-2xl border border-[#eadfc9] bg-white p-5 shadow-sm md:p-7">
                <div className="mb-6">
                  <p className="text-xs font-bold tracking-wider text-[#a17a28]">REWARD SETTINGS</p>
                  <h2 className="mt-1 text-xl font-extrabold text-[#8f101c]">အမှတ်စနစ် သတ်မှတ်ချက်များ</h2>
                </div>

                {settings ? (
                  <>
                    <div className="grid gap-5 md:grid-cols-3">
                      <Field label="10,000 ကျပ်ဝယ်လျှင် ရရှိမည့် Point">
                        <input
                          type="number"
                          min="0"
                          value={settings.points_per_10000}
                          onChange={(e) =>
                            setSettings({ ...settings, points_per_10000: Number(e.target.value) })
                          }
                        />
                      </Field>
                      <Field label="Point တစ်မှတ်၏ တန်ဖိုး (ကျပ်)">
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          value={settings.point_value_mmk}
                          onChange={(e) =>
                            setSettings({ ...settings, point_value_mmk: Number(e.target.value) })
                          }
                        />
                      </Field>
                      <Field label="အများဆုံး သုံးစွဲခွင့် (%)">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          value={settings.max_redemption_percent}
                          onChange={(e) =>
                            setSettings({ ...settings, max_redemption_percent: Number(e.target.value) })
                          }
                        />
                      </Field>
                    </div>
                    <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-xl bg-[#fff8e9] p-4">
                      <div className="text-sm leading-6 text-stone-600">
                        လက်ရှိစနစ် - 10,000 ကျပ်ဝယ်လျှင် {numberFormat(settings.points_per_10000)} Points၊
                        1 Point = {settings.point_value_mmk} ကျပ်
                      </div>
                      <button
                        onClick={saveSettings}
                        disabled={saving}
                        className="rounded-xl bg-[#8f101c] px-6 py-3 text-sm font-bold text-white shadow-md disabled:opacity-50"
                      >
                        {saving ? "သိမ်းဆည်းနေသည်..." : "သတ်မှတ်ချက် သိမ်းမည်"}
                      </button>
                    </div>
                  </>
                ) : (
                  <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800">
                    point_settings ထဲတွင် သတ်မှတ်ချက်အချက်အလက် မရှိသေးပါ။
                  </p>
                )}
              </section>

              <section className="mt-6 overflow-hidden rounded-2xl border border-[#eadfc9] bg-white shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 px-5 py-5">
                  <div>
                    <h2 className="text-lg font-extrabold text-[#8f101c]">ဖောက်သည်အမှတ်စာရင်း</h2>
                    <p className="mt-1 text-xs text-stone-500">လက်ကျန်နှင့် အကြွေးအမှတ်များ</p>
                  </div>
                  <input
                    className="max-w-xs"
                    placeholder="User ID ဖြင့် ရှာရန်"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[680px] text-left text-sm">
                    <thead className="bg-[#fff8e9] text-stone-600">
                      <tr>
                        <th className="px-5 py-4">ဖောက်သည် User ID</th>
                        <th className="px-5 py-4">လက်ကျန် Point</th>
                        <th className="px-5 py-4">အကြွေး Point</th>
                        <th className="px-5 py-4">နောက်ဆုံးပြင်ဆင်ချိန်</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredCustomers.map((customer) => (
                        <tr key={customer.user_id} className="border-t border-stone-100">
                          <td className="px-5 py-4 font-mono text-xs">{customer.user_id}</td>
                          <td className="px-5 py-4 font-bold text-emerald-700">{numberFormat(customer.balance)}</td>
                          <td className="px-5 py-4 font-bold text-red-700">{numberFormat(customer.debt_points)}</td>
                          <td className="px-5 py-4 text-stone-500">
                            {new Date(customer.updated_at).toLocaleString("en-GB")}
                          </td>
                        </tr>
                      ))}
                      {filteredCustomers.length === 0 && (
                        <tr><td colSpan={4} className="px-5 py-10 text-center text-stone-400">ဖောက်သည်အမှတ်စာရင်း မရှိသေးပါ။</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="mt-6 overflow-hidden rounded-2xl border border-[#eadfc9] bg-white shadow-sm">
                <div className="border-b border-stone-100 px-5 py-5">
                  <h2 className="text-lg font-extrabold text-[#8f101c]">Point အရောင်းအဝယ်မှတ်တမ်း</h2>
                  <p className="mt-1 text-xs text-stone-500">နောက်ဆုံးမှတ်တမ်း 100 ခု</p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] text-left text-sm">
                    <thead className="bg-[#fff8e9] text-stone-600">
                      <tr>
                        <th className="px-5 py-4">ရက်စွဲ</th>
                        <th className="px-5 py-4">User ID</th>
                        <th className="px-5 py-4">အမျိုးအစား</th>
                        <th className="px-5 py-4">Point</th>
                        <th className="px-5 py-4">အသေးစိတ်</th>
                      </tr>
                    </thead>
                    <tbody>
                      {transactions.map((item) => (
                        <tr key={item.id} className="border-t border-stone-100">
                          <td className="px-5 py-4 text-stone-500">{new Date(item.created_at).toLocaleString("en-GB")}</td>
                          <td className="px-5 py-4 font-mono text-xs">{item.user_id}</td>
                          <td className="px-5 py-4">{item.transaction_type}</td>
                          <td className={`px-5 py-4 font-bold ${Number(item.points) >= 0 ? "text-emerald-700" : "text-red-700"}`}>
                            {Number(item.points) > 0 ? "+" : ""}{numberFormat(item.points)}
                          </td>
                          <td className="px-5 py-4">{item.description || item.event_key || "—"}</td>
                        </tr>
                      ))}
                      {transactions.length === 0 && (
                        <tr><td colSpan={5} className="px-5 py-10 text-center text-stone-400">Point မှတ်တမ်း မရှိသေးပါ။</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
          <p className="mt-8 text-center text-xs text-stone-400">© 2026 Pyinsara · ထွန်းအမှုန့်စုံ</p>
        </div>
      </main>
    </div>
  );
}

function Stat({ title, value, note }: { title: string; value: string; note: string }) {
  return (
    <div className="rounded-2xl border border-[#eadfc9] bg-white p-5 shadow-sm">
      <p className="text-sm font-semibold text-stone-500">{title}</p>
      <p className="mt-3 break-words text-2xl font-black text-[#8f101c]">{value}</p>
      <p className="mt-2 text-xs text-stone-400">{note}</p>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-semibold text-stone-600">{label}</span>
      {children}
    </label>
  );
}
