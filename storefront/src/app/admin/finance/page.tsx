"use client";

import OwlLoader from "@/components/owl-loader";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type Order = {
  id: string;
  order_number: string;
  total_mmk: number;
  subtotal_mmk: number;
  payment_status: string;
  status: string;
  created_at: string;
};

type OrderItem = {
  order_id: string;
  line_total_mmk: number;
  quantity: number;
  unit_cost_mmk: number;
};

type Expense = {
  id: string;
  expense_date: string;
  category: string;
  description: string | null;
  amount_mmk: number;
};

const money = (value: number) =>
  `${new Intl.NumberFormat("en-US").format(Math.round(value || 0))} ကျပ်`;

export default function AdminFinancePage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [items, setItems] = useState<OrderItem[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [category, setCategory] = useState("အထွေထွေ");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [expenseDate, setExpenseDate] = useState(
    new Date().toISOString().slice(0, 10)
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");

    const [orderResult, expenseResult] = await Promise.all([
      supabase
        .from("orders")
        .select("id,order_number,total_mmk,subtotal_mmk,payment_status,status,created_at")
        .order("created_at", { ascending: false }),
      supabase
        .from("expenses")
        .select("id,expense_date,category,description,amount_mmk")
        .order("expense_date", { ascending: false }),
    ]);

    if (orderResult.error || expenseResult.error) {
      setError(
        orderResult.error?.message ||
        expenseResult.error?.message ||
        "စာရင်းရယူ၍ မရပါ"
      );
      setLoading(false);
      return;
    }

    const loadedOrders = orderResult.data || [];
    setOrders(loadedOrders);
    setExpenses(expenseResult.data || []);

    const paidOrders = loadedOrders.filter(
      (order) =>
        order.payment_status === "paid" &&
        order.status !== "cancelled"
    );

    if (paidOrders.length > 0) {
      const orderIds = paidOrders.map((order) => order.id);
      const { data, error: itemError } = await supabase
        .from("order_items")
        .select("order_id,line_total_mmk,quantity,unit_cost_mmk")
        .in("order_id", orderIds);

      if (itemError) {
        setError(itemError.message);
      } else {
        setItems(data || []);
      }
    } else {
      setItems([]);
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    const refreshFromRealtime = () => { void loadData(); };
    window.addEventListener("pyinsara:data-changed", refreshFromRealtime);
    return () => window.removeEventListener("pyinsara:data-changed", refreshFromRealtime);
  }, [loadData]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const paidOrders = orders.filter(
    (order) =>
      order.payment_status === "paid" &&
      order.status !== "cancelled"
  );

  const revenue = paidOrders.reduce(
    (sum, order) => sum + Number(order.total_mmk || 0),
    0
  );

  const productCost = items.reduce(
    (sum, item) =>
      sum +
      Number(item.quantity || 0) *
      Number(item.unit_cost_mmk || 0),
    0
  );

  const totalExpenses = expenses.reduce(
    (sum, expense) => sum + Number(expense.amount_mmk || 0),
    0
  );

  const grossProfit = items.reduce(
    (sum, item) =>
      sum +
      Number(item.line_total_mmk || 0) -
      Number(item.quantity || 0) * Number(item.unit_cost_mmk || 0),
    0
  );

  const netProfit = grossProfit - totalExpenses;

  const addExpense = async () => {
    setError("");
    setMessage("");

    const expenseAmount = Number(amount);

    if (!Number.isSafeInteger(expenseAmount) || expenseAmount <= 0) {
      setError("အသုံးစရိတ်ကို အပေါင်းကိန်းပြည့် ထည့်ပါ");
      return;
    }

    if (!expenseDate) {
      setError("ရက်စွဲရွေးချယ်ပါ");
      return;
    }

    setSaving(true);

    const { error: insertError } = await supabase
      .from("expenses")
      .insert({
        expense_date: expenseDate,
        category,
        description: description.trim() || null,
        amount_mmk: expenseAmount,
      });

    if (insertError) {
      setError(insertError.message);
    } else {
      setMessage("အသုံးစရိတ် မှတ်တမ်းသိမ်းပြီးပါပြီ");
      setAmount("");
      setDescription("");
      await loadData();
    }

    setSaving(false);
  };

  const today = new Date().toISOString().slice(0, 10);
  const month = today.slice(0, 7);

  const todayRevenue = paidOrders
    .filter((order) => order.created_at.slice(0, 10) === today)
    .reduce((sum, order) => sum + Number(order.total_mmk || 0), 0);

  const monthRevenue = paidOrders
    .filter((order) => order.created_at.slice(0, 7) === month)
    .reduce((sum, order) => sum + Number(order.total_mmk || 0), 0);

  const expenseCategories = [
    "အထွေထွေ",
    "ပို့ဆောင်ခ",
    "လစာ",
    "ဆိုင်ခန်းငှားရမ်းခ",
    "မီး/ရေ",
    "ထုပ်ပိုးပစ္စည်း",
    "ကြော်ငြာ",
    "အခြား",
  ];

  return (
    <main className="min-h-screen bg-[#F7F1E8] px-4 py-6 text-[#302326] sm:px-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <header>
          <p className="text-xs font-semibold tracking-[0.25em] text-[#B99558]">
            PYINSARA ADMIN
          </p>
          <h1 className="mt-2 text-2xl font-bold">Finance & Profit</h1>
          <p className="mt-1 text-sm text-[#806E68]">
            ငွေစာရင်းနှင့် လုပ်ငန်းအမြတ်အစွန်း
          </p>
        </header>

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

        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            { label: "စုစုပေါင်း အရောင်းဝင်ငွေ", value: revenue },
            { label: "ကုန်ပစ္စည်း ကုန်ကျစရိတ်", value: productCost },
            { label: "စုစုပေါင်း အသုံးစရိတ်", value: totalExpenses },
            { label: "ခန့်မှန်း အသားတင်အမြတ်", value: netProfit },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-2xl border border-[#E5D8C8] bg-white p-4"
            >
              <p className="text-xs text-[#806E68]">{item.label}</p>
              <p className="mt-2 break-words text-xl font-bold text-[#791E30]">
                {money(item.value)}
              </p>
            </div>
          ))}
        </section>

        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-[#E5D8C8] bg-white p-4">
            <p className="text-sm text-[#806E68]">ယနေ့ အရောင်းဝင်ငွေ</p>
            <p className="mt-2 text-xl font-bold">{money(todayRevenue)}</p>
          </div>
          <div className="rounded-2xl border border-[#E5D8C8] bg-white p-4">
            <p className="text-sm text-[#806E68]">ယခုလ အရောင်းဝင်ငွေ</p>
            <p className="mt-2 text-xl font-bold">{money(monthRevenue)}</p>
          </div>
        </section>

        <section className="rounded-2xl border border-[#E5D8C8] bg-white p-4 sm:p-5">
          <h2 className="text-lg font-bold">အသုံးစရိတ် အသစ်ထည့်ရန်</h2>

          <label className="mt-4 block text-sm font-medium">အမျိုးအစား</label>
          <select
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            className="mt-2 w-full rounded-xl border border-[#E5D8C8] bg-white px-4 py-3 text-sm"
          >
            {expenseCategories.map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>

          <label className="mt-4 block text-sm font-medium">ပမာဏ (ကျပ်)</label>
          <input
            type="number"
            min="1"
            step="1"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            placeholder="အသုံးစရိတ် ပမာဏ"
            className="mt-2 w-full rounded-xl border border-[#E5D8C8] px-4 py-3 text-sm"
          />

          <label className="mt-4 block text-sm font-medium">ရက်စွဲ</label>
          <input
            type="date"
            value={expenseDate}
            onChange={(event) => setExpenseDate(event.target.value)}
            className="mt-2 w-full rounded-xl border border-[#E5D8C8] px-4 py-3 text-sm"
          />

          <label className="mt-4 block text-sm font-medium">အသေးစိတ်</label>
          <input
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="အသုံးစရိတ် အကြောင်းအရာ"
            className="mt-2 w-full rounded-xl border border-[#E5D8C8] px-4 py-3 text-sm"
          />

          <button
            type="button"
            onClick={addExpense}
            disabled={saving}
            className="mt-4 w-full rounded-xl bg-[#791E30] py-3 font-bold text-white disabled:opacity-50"
          >
            {saving ? "သိမ်းဆည်းနေသည်..." : "အသုံးစရိတ် သိမ်းမည်"}
          </button>
        </section>

        <section className="rounded-2xl border border-[#E5D8C8] bg-white p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-bold">အရောင်းမှတ်တမ်း</h2>
            <button
              type="button"
              onClick={loadData}
              disabled={loading}
              className="rounded-lg border border-[#B99558] px-3 py-2 text-xs font-semibold text-[#791E30]"
            >
              ပြန်လည်ရယူရန်
            </button>
          </div>

          {loading ? (
            <OwlLoader className="!min-h-[150px]" />
          ) : paidOrders.length === 0 ? (
            <p className="py-8 text-center text-sm text-[#806E68]">
              Paid အော်ဒါ မရှိသေးပါ
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {paidOrders.slice(0, 50).map((order) => (
                <div
                  key={order.id}
                  className="flex items-center justify-between gap-3 border-b border-[#F0E8DE] pb-3 last:border-0"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">
                      #{order.order_number}
                    </p>
                    <p className="mt-1 text-xs text-[#806E68]">
                      {new Date(order.created_at).toLocaleString("en-GB")}
                    </p>
                  </div>
                  <p className="shrink-0 text-sm font-bold text-[#791E30]">
                    {money(Number(order.total_mmk))}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-[#E5D8C8] bg-white p-4 sm:p-5">
          <h2 className="text-lg font-bold">အသုံးစရိတ်မှတ်တမ်း</h2>

          {loading ? (
            <OwlLoader className="!min-h-[120px]" />
          ) : expenses.length === 0 ? (
            <p className="py-6 text-center text-sm text-[#806E68]">
              အသုံးစရိတ် မရှိသေးပါ
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {expenses.slice(0, 100).map((expense) => (
                <div
                  key={expense.id}
                  className="flex items-start justify-between gap-3 border-b border-[#F0E8DE] pb-3 last:border-0"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">{expense.category}</p>
                    <p className="mt-1 break-words text-xs text-[#806E68]">
                      {expense.description || "မှတ်ချက်မရှိ"}
                    </p>
                    <p className="mt-1 text-[11px] text-[#9A8980]">
                      {expense.expense_date}
                    </p>
                  </div>
                  <p className="shrink-0 text-sm font-bold text-red-700">
                    -{money(Number(expense.amount_mmk))}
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
