"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

type Stats = {
  orders: number;
  pending: number;
  delivered: number;
  customers: number;
  products: number;
  lowStock: number;
  sales: number;
  profit: number;
  walletPending: number;
  walletAmount: number;
};

const initialStats: Stats = {
  orders: 0,
  pending: 0,
  delivered: 0,
  customers: 0,
  products: 0,
  lowStock: 0,
  sales: 0,
  profit: 0,
  walletPending: 0,
  walletAmount: 0,
};

const money = (value: number) =>
  new Intl.NumberFormat("my-MM").format(Math.round(value)) + " ကျပ်";

export default function AdminDashboardPage() {
  const [stats, setStats] = useState(initialStats);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const [
        ordersResult,
        customersResult,
        productsResult,
        walletResult,
      ] = await Promise.all([
        supabase
          .from("orders")
          .select("id,status,payment_status,total_mmk", { count: "exact" }),
        supabase
          .from("profiles")
          .select("id", { count: "exact", head: true }),
        supabase
          .from("products")
          .select("id,stock_qty,is_active"),
        supabase
          .from("wallet_requests")
          .select("id,amount_mmk,status")
          .eq("status", "pending"),
      ]);

      if (ordersResult.error) throw ordersResult.error;
      if (customersResult.error) throw customersResult.error;
      if (productsResult.error) throw productsResult.error;
      if (walletResult.error) throw walletResult.error;

      const orders = ordersResult.data ?? [];
      const products = productsResult.data ?? [];
      const walletRequests = walletResult.data ?? [];

      const completedOrders = orders.filter(
        (order) =>
          order.payment_status === "paid" &&
          order.status !== "cancelled"
      );

      const sales = completedOrders.reduce(
        (sum, order) => sum + Number(order.total_mmk || 0),
        0
      );

      const orderIds = completedOrders.map((order) => order.id);
      let profit = 0;

      if (orderIds.length > 0) {
        const { data: orderItems, error: itemsError } = await supabase
          .from("order_items")
          .select("order_id,quantity,unit_price_mmk,unit_cost_mmk")
          .in("order_id", orderIds);

        if (itemsError) throw itemsError;

        const cost = (orderItems ?? []).reduce(
          (sum, item) =>
            sum +
            Number(item.quantity || 0) * Number(item.unit_cost_mmk || 0),
          0
        );

        const itemSales = (orderItems ?? []).reduce(
          (sum, item) =>
            sum +
            Number(item.quantity || 0) * Number(item.unit_price_mmk || 0),
          0
        );

        const deliveryAndDiscountDifference =
          sales - itemSales;

        profit = sales - cost - deliveryAndDiscountDifference;
      }

      setStats({
        orders: ordersResult.count ?? orders.length,
        pending: orders.filter((order) => order.status === "pending").length,
        delivered: orders.filter((order) => order.status === "delivered").length,
        customers: customersResult.count ?? 0,
        products: products.filter((product) => product.is_active).length,
        lowStock: products.filter(
          (product) => product.is_active && Number(product.stock_qty) <= 5
        ).length,
        sales,
        profit,
        walletPending: walletRequests.length,
        walletAmount: walletRequests.reduce(
          (sum, item) => sum + Number(item.amount_mmk || 0),
          0
        ),
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Dashboard Data ဖတ်မရပါ။"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const refreshFromRealtime = () => { void loadDashboard(); };
    window.addEventListener("pyinsara:data-changed", refreshFromRealtime);
    return () => window.removeEventListener("pyinsara:data-changed", refreshFromRealtime);
  }, [loadDashboard]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const cards = [
    { title: "စုစုပေါင်း အမှာစာ", value: stats.orders, icon: "🛍️" },
    { title: "အမှာစာအသစ်", value: stats.pending, icon: "📥" },
    { title: "ပို့ဆောင်ပြီး", value: stats.delivered, icon: "🚚" },
    { title: "ဖောက်သည်", value: stats.customers, icon: "👥" },
    { title: "ရောင်းချနေသော ပစ္စည်း", value: stats.products, icon: "📦" },
    { title: "Stock ၅ နှင့်အောက်", value: stats.lowStock, icon: "⚠️" },
    { title: "ငွေဖြည့်/ထုတ် စောင့်ဆိုင်းမှု", value: stats.walletPending, icon: "💳" },
  ];

  const modules = [
    ["ဆိုင်အရောင်း POS", "/admin/pos", "🧾"],
    ["အမှာစာများ", "/admin/orders", "🛍️"],
    ["ကုန်ပစ္စည်းနှင့် Stock", "/admin/products", "📦"],
    ["ဖောက်သည်များ", "/admin/customers", "👥"],
    ["Customer Password Recovery", "/admin/customer-recovery", "🔐"],
    ["Wallet Requests", "/admin/wallet", "💳"],
    ["Points", "/admin/points", "⭐"],
    ["အမြတ်နှင့် အသုံးစရိတ်", "/admin/finance", "📊"],
    ["သစ္စာဓမ္မ", "/admin/dhamma", "📚"],
    ["ငွေပေးချေမှု ဆက်တင်", "/admin/payment-settings", "💰"],
    ["Community တိုင်ကြားချက်များ", "/admin/community", "🛡️"],
  ];

  return (
    <main className="mx-auto max-w-7xl px-4 py-8">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-gradient-to-br from-[#541522] to-[#791e30] p-6 text-white shadow-lg sm:p-9">
        <div>
          <p className="text-xs font-bold tracking-[0.2em] text-[#e2c17d]">
            PYINSARA MANAGEMENT
          </p>
          <h1 className="mt-3 text-2xl font-extrabold sm:text-3xl">
            Admin Dashboard
          </h1>
          <p className="mt-2 text-sm text-[#f7f1e8]/80">
            လုပ်ငန်းအချက်အလက်များနှင့် စီမံခန့်ခွဲမှု
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
        <Link
          href="/"
          className="rounded-xl bg-[#e2c17d] px-4 py-2 text-sm font-extrabold text-[#541522]"
        >
          ← ပင်မစာမျက်နှာသို့
        </Link>
        <button
          onClick={loadDashboard}
          disabled={loading}
          className="rounded-xl border border-[#e2c17d] px-4 py-2 text-sm font-bold text-[#e2c17d] disabled:opacity-50"
        >
          {loading ? "ဖတ်နေသည်..." : "↻ ပြန်လည်ဖတ်ရန်"}
        </button>
        </div>
      </section>

      {error && (
        <div className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          Data ဖတ်မရပါ — {error}
        </div>
      )}

      <section className="mt-7 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {cards.map((card) => (
          <article
            key={card.title}
            className="rounded-2xl border border-[#b99558]/40 bg-white p-4 shadow-sm"
          >
            <span className="text-2xl">{card.icon}</span>
            <p className="mt-3 text-xs font-semibold text-stone-500">
              {card.title}
            </p>
            <p className="mt-1 text-2xl font-extrabold text-[#791e30]">
              {loading ? "—" : card.value.toLocaleString("my-MM")}
            </p>
          </article>
        ))}
      </section>

      <section className="mt-5 grid gap-4 sm:grid-cols-2">
        <article className="rounded-2xl border border-[#b99558]/40 bg-white p-5">
          <p className="text-sm font-bold text-stone-500">ငွေပေးချေပြီး အရောင်း</p>
          <p className="mt-2 text-2xl font-extrabold text-[#791e30]">
            {loading ? "—" : money(stats.sales)}
          </p>
        </article>
        <article className="rounded-2xl border border-[#b99558]/40 bg-white p-5">
          <p className="text-sm font-bold text-stone-500">ခန့်မှန်း ကုန်ပစ္စည်းအမြတ်</p>
          <p className="mt-2 text-2xl font-extrabold text-[#791e30]">
            {loading ? "—" : money(stats.profit)}
          </p>
          <p className="mt-2 text-xs text-stone-400">
            Order item ကုန်ကျစရိတ်အပေါ် အခြေခံထားပြီး အသုံးစရိတ်များ မနုတ်ရသေးပါ။
          </p>
        </article>
        <article className="rounded-2xl border border-[#b99558]/40 bg-white p-5 sm:col-span-2">
          <p className="text-sm font-bold text-stone-500">
            စောင့်ဆိုင်းနေသော Wallet တောင်းဆိုငွေ
          </p>
          <p className="mt-2 text-2xl font-extrabold text-[#791e30]">
            {loading ? "—" : money(stats.walletAmount)}
          </p>
        </article>
      </section>

      <section className="mt-8">
        <h2 className="mb-4 text-lg font-extrabold text-[#541522]">
          စီမံခန့်ခွဲမှု ကဏ္ဍများ
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {modules.map(([title, href, icon]) => (
            <Link
              key={href}
              href={href}
              className="rounded-2xl border border-[#b99558]/40 bg-white p-4 shadow-sm transition hover:border-[#791e30] hover:shadow-md"
            >
              <span className="text-2xl">{icon}</span>
              <p className="mt-3 text-sm font-extrabold text-[#791e30]">
                {title}
              </p>
              <p className="mt-2 text-xs text-stone-400">ဖွင့်ရန် →</p>
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}
