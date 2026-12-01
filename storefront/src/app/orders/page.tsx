"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Order = {
  id: string;
  order_number: string;
  status: string;
  payment_status: string;
  subtotal_mmk: number;
  delivery_fee_mmk: number;
  total_mmk: number;
  created_at: string;
};

const statusLabels: Record<string, string> = {
  pending: "စောင့်ဆိုင်းနေသည်",
  confirmed: "အတည်ပြုပြီး",
  packing: "ထုပ်ပိုးနေသည်",
  shipped: "ပို့ဆောင်နေသည်",
  delivered: "ပို့ဆောင်ပြီး",
  cancelled: "ပယ်ဖျက်ပြီး",
};

const paymentLabels: Record<string, string> = {
  unpaid: "ငွေမချေရသေးပါ",
  pending_verification: "ငွေပေးချေမှု စစ်ဆေးနေသည်",
  paid: "ငွေပေးချေပြီး",
  failed: "ငွေပေးချေမှု မအောင်မြင်ပါ",
  refunded: "ငွေပြန်အမ်းပြီး",
};

export default function OrdersPage() {
  const router = useRouter();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function loadOrders() {
      const { data: auth } = await supabase.auth.getUser();

      if (!auth.user) {
        router.push("/login");
        return;
      }

      const { data, error: queryError } = await supabase
        .from("orders")
        .select(
          "id, order_number, status, payment_status, subtotal_mmk, delivery_fee_mmk, total_mmk, created_at"
        )
        .eq("user_id", auth.user.id)
        .order("created_at", { ascending: false });

      if (queryError) {
        setError(queryError.message);
      } else {
        setOrders((data || []) as Order[]);
      }

      setLoading(false);
    }

    loadOrders();
  }, [router]);

  const money = (value: number) =>
    new Intl.NumberFormat("en-US").format(Number(value || 0)) + " ကျပ်";

  return (
    <main className="min-h-screen bg-[#fffdf9] px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-4xl">
        <div className="mb-8 rounded-3xl bg-gradient-to-r from-[#74121b] to-[#a5222d] p-6 text-white shadow-lg sm:p-8">
          <p className="mb-2 text-sm font-medium text-[#f5d98e]">
            PYINSARA · ပဉ္စရာ
          </p>
          <h1 className="text-2xl font-bold sm:text-3xl">
            ကျွန်ုပ်၏ အော်ဒါများ
          </h1>
          <p className="mt-2 text-sm text-red-100">
            မှာယူထားသော ပစ္စည်းများနှင့် ပို့ဆောင်မှုအခြေအနေကို ကြည့်ရှုနိုင်ပါသည်။
          </p>
          <div className="mt-5 h-1 w-16 rounded-full bg-[#d6a83e]" />
        </div>

        {loading ? (
          <div className="rounded-2xl border border-[#eee2c9] bg-white p-12 text-center">
            <p className="text-[#8b6b37]">အော်ဒါများကို ဖတ်ရှုနေပါသည်...</p>
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-red-700">
            အော်ဒါများ ဖတ်ရှုရာတွင် အမှားရှိနေပါသည်။
            <p className="mt-2 text-sm">{error}</p>
          </div>
        ) : orders.length === 0 ? (
          <section className="rounded-2xl border border-[#eee2c9] bg-white px-6 py-14 text-center shadow-sm">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-[#fff4dc] text-3xl">
              🛍️
            </div>
            <h2 className="text-lg font-bold text-[#74121b]">
              အော်ဒါမရှိသေးပါ
            </h2>
            <p className="mt-2 text-sm text-stone-500">
              စတင်ဈေးဝယ်ပြီး သင်၏အော်ဒါများကို ဒီနေရာတွင် ကြည့်ရှုနိုင်ပါသည်။
            </p>
            <Link
              href="/"
              className="mt-6 inline-block rounded-xl bg-[#991b25] px-7 py-3 font-semibold text-white shadow-sm transition hover:bg-[#74121b]"
            >
              ဈေးဝယ်ရန်
            </Link>
          </section>
        ) : (
          <div className="space-y-4">
            <div className="mb-5 flex items-center justify-between">
              <p className="font-semibold text-stone-700">
                အော်ဒါစုစုပေါင်း
              </p>
              <span className="rounded-full bg-[#fff1d2] px-4 py-2 text-sm font-bold text-[#8a641d]">
                {orders.length} ခု
              </span>
            </div>

            {orders.map((order) => (
              <article
                key={order.id}
                className="overflow-hidden rounded-2xl border border-[#eee2c9] bg-white shadow-sm transition hover:shadow-md"
              >
                <div className="flex flex-wrap items-start justify-between gap-4 p-5 sm:p-6">
                  <div>
                    <p className="text-xs font-medium text-stone-400">
                      အော်ဒါနံပါတ်
                    </p>
                    <h2 className="mt-1 text-lg font-bold text-[#991b25]">
                      {order.order_number}
                    </h2>
                    <p className="mt-2 text-xs text-stone-500">
                      {new Date(order.created_at).toLocaleString("en-GB")}
                    </p>
                  </div>

                  <div className="text-left sm:text-right">
                    <p className="text-xs text-stone-400">စုစုပေါင်းကျသင့်ငွေ</p>
                    <p className="mt-1 text-xl font-bold text-[#74121b]">
                      {money(order.total_mmk)}
                    </p>
                    <span className="mt-2 inline-block rounded-full bg-[#fff4dc] px-3 py-1 text-xs font-semibold text-[#8a641d]">
                      {statusLabels[order.status] || order.status}
                    </span>
                  </div>
                </div>

                <div className="border-t border-[#f1e8d7] bg-[#fffdf9] px-5 py-4 sm:px-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs text-stone-400">ငွေပေးချေမှုအခြေအနေ</p>
                      <p className="mt-1 text-sm font-semibold text-stone-700">
                        {paymentLabels[order.payment_status] ||
                          order.payment_status}
                      </p>
                    </div>

                    <Link
                      href={`/orders/${order.id}`}
                      className="rounded-xl border border-[#991b25] px-4 py-2.5 text-sm font-semibold text-[#991b25] transition hover:bg-[#991b25] hover:text-white"
                    >
                      အသေးစိတ်ကြည့်ရန် →
                    </Link>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}

        <div className="mt-8 text-center">
          <Link href="/" className="text-sm font-semibold text-[#991b25]">
            ← ဈေးဝယ်စာမျက်နှာသို့ ပြန်သွားရန်
          </Link>
        </div>
      </div>
    </main>
  );
}
