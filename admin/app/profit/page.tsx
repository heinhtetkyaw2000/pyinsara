"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabase } from "../../lib/supabase";

type Order = {
  id: string;
  order_number: string;
  customer_name: string;
  subtotal_mmk: number;
  delivery_fee_mmk: number;
  points_discount_mmk: number;
  payment_status: string;
  created_at: string;
  order_items: {
    product_name_my: string;
    quantity: number;
    unit_cost_mmk: number;
    line_total_mmk: number;
  }[];
};

type Expense = {
  id: string;
  expense_date: string;
  category: string;
  description: string | null;
  amount_mmk: number;
};

const money = (n: number) =>
  `${Math.round(n).toLocaleString("en-US")} ကျပ်`;

export default function ProfitPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    setLoading(true);
    setError("");

    const [orderResult, expenseResult] = await Promise.all([
      supabase
        .from("orders")
        .select(`
          id, order_number, customer_name, subtotal_mmk,
          delivery_fee_mmk, points_discount_mmk,
          payment_status, created_at,
          order_items (
            product_name_my, quantity, unit_cost_mmk, line_total_mmk
          )
        `)
        .eq("payment_status", "paid")
        .order("created_at", { ascending: false }),

      supabase
        .from("expenses")
        .select("id, expense_date, category, description, amount_mmk")
        .order("expense_date", { ascending: false }),
    ]);

    if (orderResult.error) {
      setError("အော်ဒါစာရင်း ဖတ်မရပါ။ " + orderResult.error.message);
    } else if (expenseResult.error) {
      setError("အသုံးစရိတ်စာရင်း ဖတ်မရပါ။ " + expenseResult.error.message);
    } else {
      setOrders((orderResult.data || []) as unknown as Order[]);
      setExpenses((expenseResult.data || []) as Expense[]);
    }

    setLoading(false);
  }

  const totals = useMemo(() => {
    const revenue = orders.reduce(
      (sum, order) =>
        sum +
        Number(order.subtotal_mmk || 0) -
        Number(order.points_discount_mmk || 0),
      0
    );

    const cost = orders.reduce(
      (sum, order) =>
        sum +
        (order.order_items || []).reduce(
          (itemSum, item) =>
            itemSum +
            Number(item.unit_cost_mmk || 0) * Number(item.quantity || 0),
          0
        ),
      0
    );

    const expenseTotal = expenses.reduce(
      (sum, expense) => sum + Number(expense.amount_mmk || 0),
      0
    );

    return {
      revenue,
      cost,
      expenseTotal,
      grossProfit: revenue - cost,
      netProfit: revenue - cost - expenseTotal,
    };
  }, [orders, expenses]);

  return (
    <div className="min-h-screen bg-[#fffaf7] text-stone-800">
      <aside className="fixed left-0 top-0 z-20 hidden h-screen w-[245px] flex-col bg-[#8f101c] p-6 text-white md:flex">
        <div className="mb-10">
          <div className="text-2xl font-black text-[#f3cf75]">PYINSARA</div>
          <div className="mt-1 text-sm text-white/70">Admin Management</div>
        </div>
        <nav className="flex flex-col gap-2 text-sm">
          <Link className="rounded-xl px-4 py-3 hover:bg-white/10" href="/">Dashboard</Link>
          <Link className="rounded-xl px-4 py-3 hover:bg-white/10" href="/products">Products</Link>
          <Link className="rounded-xl px-4 py-3 hover:bg-white/10" href="/categories">Categories</Link>
          <Link className="rounded-xl px-4 py-3 hover:bg-white/10" href="/orders">Orders</Link>
          <Link className="rounded-xl px-4 py-3 hover:bg-white/10" href="/payments">Payment Status</Link>
          <Link className="rounded-xl bg-white/15 px-4 py-3 font-bold text-[#f3cf75]" href="/profit">Profit</Link>
          <Link className="rounded-xl px-4 py-3 hover:bg-white/10" href="/points">Point Management</Link>
        </nav>
        <div className="mt-auto text-xs text-white/60">ထွန်းအမှုန့်စုံ · Pyinsara</div>
      </aside>

      <main className="min-h-screen px-4 py-6 md:ml-[245px] md:px-8 md:py-9">
        <div className="mx-auto max-w-6xl">
          <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-[#a17a28]">FINANCIAL OVERVIEW</p>
              <h1 className="mt-1 text-3xl font-black text-[#8f101c]">အမြတ်အစွန်းစာရင်း</h1>
              <p className="mt-2 text-sm text-stone-500">ငွေပေးချေပြီးသော အော်ဒါများ၏ အမြတ်နှင့် အသုံးစရိတ်</p>
            </div>
            <button
              onClick={loadData}
              className="rounded-xl border border-[#d8bd82] bg-white px-5 py-3 text-sm font-bold text-[#8f101c] shadow-sm"
            >
              ↻ ပြန်စစ်မည်
            </button>
          </div>

          {loading ? (
            <div className="rounded-2xl bg-white p-12 text-center shadow-sm">စာရင်းတွက်ချက်နေပါသည်...</div>
          ) : error ? (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-red-700">{error}</div>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <Stat title="ကုန်ပစ္စည်းရောင်းရငွေ" value={money(totals.revenue)} note="Points လျှော့ငွေ နုတ်ပြီး" />
                <Stat title="ကုန်ပစ္စည်းရင်းဈေး" value={money(totals.cost)} note="ရောင်းပြီးသော ပစ္စည်းများ" />
                <Stat title="အခြားအသုံးစရိတ်" value={money(totals.expenseTotal)} note="Expenses စာရင်းမှ" />
                <Stat title="အသားတင်အမြတ်" value={money(totals.netProfit)} note="ရောင်းရငွေ − ရင်းဈေး − အသုံးစရိတ်" highlight />
              </div>

              <div className="mt-6 grid gap-5 lg:grid-cols-2">
                <section className="rounded-2xl border border-[#eadfc9] bg-white p-6 shadow-sm">
                  <h2 className="mb-5 text-lg font-extrabold text-[#8f101c]">အမြတ်တွက်ချက်မှု</h2>
                  <Row label="ကုန်ပစ္စည်းရောင်းရငွေ" value={money(totals.revenue)} />
                  <Row label="ကုန်ပစ္စည်းရင်းဈေး" value={`− ${money(totals.cost)}`} />
                  <div className="my-3 border-t border-dashed border-stone-200" />
                  <Row label="စုစုပေါင်းအကြမ်းအမြတ်" value={money(totals.grossProfit)} />
                  <Row label="အခြားအသုံးစရိတ်" value={`− ${money(totals.expenseTotal)}`} />
                  <div className="my-3 border-t border-[#d8bd82]" />
                  <div className="flex items-center justify-between gap-3 text-lg font-black text-[#8f101c]">
                    <span>အသားတင်အမြတ်</span>
                    <span>{money(totals.netProfit)}</span>
                  </div>
                </section>

                <section className="rounded-2xl border border-[#eadfc9] bg-white p-6 shadow-sm">
                  <h2 className="mb-5 text-lg font-extrabold text-[#8f101c]">စာရင်းအကျဉ်း</h2>
                  <Row label="ငွေပေးချေပြီး အော်ဒါ" value={`${orders.length} ခု`} />
                  <Row label="အသုံးစရိတ်မှတ်တမ်း" value={`${expenses.length} ခု`} />
                  <Row label="Delivery Fee" value="အမြတ်တွက်ချက်မှုတွင် မပါဝင်ပါ" />
                  <Row label="Points လျှော့ငွေ" value="ရောင်းရငွေမှ နုတ်ထားသည်" />
                  <p className="mt-5 rounded-xl bg-[#fff8e9] p-4 text-xs leading-6 text-stone-600">
                    မှတ်ချက် - ဤစာမျက်နှာသည် payment_status = paid ဖြစ်သော အော်ဒါများကိုသာ ရေတွက်ပါသည်။ အသုံးစရိတ်အားလုံးကို Expenses ဇယားမှ ထည့်တွက်ထားပါသည်။
                  </p>
                </section>
              </div>

              <section className="mt-6 overflow-hidden rounded-2xl border border-[#eadfc9] bg-white shadow-sm">
                <div className="border-b border-stone-100 px-5 py-5">
                  <h2 className="text-lg font-extrabold text-[#8f101c]">ငွေပေးချေပြီး အော်ဒါများ</h2>
                  <p className="mt-1 text-xs text-stone-500">အော်ဒါတစ်ခုချင်းစီ၏ ရောင်းရငွေနှင့် ရင်းဈေး</p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] text-left text-sm">
                    <thead className="bg-[#fff8e9] text-stone-600">
                      <tr>
                        <th className="px-5 py-4">အော်ဒါနံပါတ်</th>
                        <th className="px-5 py-4">ဖောက်သည်</th>
                        <th className="px-5 py-4">ရောင်းရငွေ</th>
                        <th className="px-5 py-4">ရင်းဈေး</th>
                        <th className="px-5 py-4">အကြမ်းအမြတ်</th>
                        <th className="px-5 py-4">ရက်စွဲ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {orders.map((order) => {
                        const sale = Number(order.subtotal_mmk || 0) - Number(order.points_discount_mmk || 0);
                        const itemCost = (order.order_items || []).reduce(
                          (sum, item) => sum + Number(item.unit_cost_mmk || 0) * Number(item.quantity || 0),
                          0
                        );
                        return (
                          <tr key={order.id} className="border-t border-stone-100">
                            <td className="px-5 py-4 font-bold text-[#8f101c]">{order.order_number}</td>
                            <td className="px-5 py-4">{order.customer_name}</td>
                            <td className="px-5 py-4">{money(sale)}</td>
                            <td className="px-5 py-4">{money(itemCost)}</td>
                            <td className="px-5 py-4 font-bold text-emerald-700">{money(sale - itemCost)}</td>
                            <td className="px-5 py-4 text-stone-500">{new Date(order.created_at).toLocaleDateString("en-GB")}</td>
                          </tr>
                        );
                      })}
                      {orders.length === 0 && (
                        <tr><td colSpan={6} className="px-5 py-10 text-center text-stone-400">ငွေပေးချေပြီး အော်ဒါ မရှိသေးပါ။</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="mt-6 overflow-hidden rounded-2xl border border-[#eadfc9] bg-white shadow-sm">
                <div className="border-b border-stone-100 px-5 py-5">
                  <h2 className="text-lg font-extrabold text-[#8f101c]">အသုံးစရိတ်မှတ်တမ်း</h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[600px] text-left text-sm">
                    <thead className="bg-[#fff8e9] text-stone-600">
                      <tr>
                        <th className="px-5 py-4">ရက်စွဲ</th>
                        <th className="px-5 py-4">အမျိုးအစား</th>
                        <th className="px-5 py-4">အသေးစိတ်</th>
                        <th className="px-5 py-4">ငွေပမာဏ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {expenses.map((expense) => (
                        <tr key={expense.id} className="border-t border-stone-100">
                          <td className="px-5 py-4">{expense.expense_date}</td>
                          <td className="px-5 py-4">{expense.category}</td>
                          <td className="px-5 py-4">{expense.description || "—"}</td>
                          <td className="px-5 py-4 font-bold text-red-700">{money(Number(expense.amount_mmk))}</td>
                        </tr>
                      ))}
                      {expenses.length === 0 && (
                        <tr><td colSpan={4} className="px-5 py-10 text-center text-stone-400">အသုံးစရိတ် မရှိသေးပါ။</td></tr>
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

function Stat({ title, value, note, highlight = false }: {
  title: string;
  value: string;
  note: string;
  highlight?: boolean;
}) {
  return (
    <div className={`rounded-2xl border p-5 shadow-sm ${highlight ? "border-[#d8bd82] bg-[#fff6df]" : "border-[#eadfc9] bg-white"}`}>
      <p className="text-sm font-semibold text-stone-500">{title}</p>
      <p className={`mt-3 break-words text-xl font-black ${highlight ? "text-[#8f101c]" : "text-stone-800"}`}>{value}</p>
      <p className="mt-2 text-xs text-stone-400">{note}</p>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-stone-100 py-3 text-sm">
      <span className="text-stone-500">{label}</span>
      <span className="text-right font-bold text-stone-800">{value}</span>
    </div>
  );
}
