"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type CartItem = {
  product_id: string;
  product_name_my: string;
  variant_id: string;
  variant_label: string;
  quantity: number;
  unit_price_mmk: number;
};

export default function CheckoutPage() {
  const router = useRouter();
  const [items, setItems] = useState<CartItem[]>([]);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [township, setTownship] = useState("");
  const [city, setCity] = useState("");
  const [note, setNote] = useState("");
  const [points, setPoints] = useState(0);
  const [balance, setBalance] = useState(0);
  const [deliveryFee, setDeliveryFee] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const saved = localStorage.getItem("pyinsara-cart");
    if (saved) {
      try {
        setItems(JSON.parse(saved));
      } catch {
        setItems([]);
      }
    }

    async function loadCustomer() {
      const { data: auth } = await supabase.auth.getUser();

      if (!auth.user) {
        router.push("/login");
        return;
      }

      const [profileResult, pointResult, settingsResult] =
        await Promise.all([
          supabase.from("profiles").select("*").eq("id", auth.user.id).maybeSingle(),
          supabase.from("customer_points").select("balance").eq("user_id", auth.user.id).maybeSingle(),
          supabase.from("store_settings").select("delivery_fee_mmk").eq("id", 1).maybeSingle(),
        ]);

      if (profileResult.data) {
        setName(profileResult.data.full_name || "");
        setPhone(profileResult.data.phone || "");
        setAddress(profileResult.data.address || "");
        setTownship(profileResult.data.township || "");
        setCity(profileResult.data.city || "");
      }

      setBalance(Number(pointResult.data?.balance || 0));
      setDeliveryFee(Number(settingsResult.data?.delivery_fee_mmk || 0));
    }

    loadCustomer();
  }, [router]);

  const subtotal = items.reduce(
    (sum, item) => sum + item.quantity * item.unit_price_mmk,
    0
  );

  const maxPoints = Math.min(balance, Math.floor(subtotal));
  const validPoints = Math.min(Math.max(0, Math.floor(points || 0)), maxPoints);
  const total = subtotal + deliveryFee - validPoints;

  const money = (value: number) =>
    new Intl.NumberFormat("en-US").format(value) + " ကျပ်";

  async function placeOrder() {
    setError("");

    if (!name.trim() || !phone.trim() || !address.trim() || !township.trim() || !city.trim()) {
      setError("အမည်၊ ဖုန်း၊ လိပ်စာ၊ မြို့နယ်နှင့် မြို့တို့ကို ဖြည့်ပါ။");
      return;
    }

    if (items.length === 0) {
      setError("ဈေးခြင်းတောင်းထဲတွင် ပစ္စည်းမရှိပါ။");
      return;
    }

    setLoading(true);

    try {
      const { data: auth } = await supabase.auth.getUser();

      if (!auth.user) {
        router.push("/login");
        return;
      }

      const orderItems = items.map((item) => ({
        product_id: item.product_id,
        variant_id: item.variant_id,
        quantity: item.quantity,
      }));

      const { data, error: orderError } = await supabase.rpc("place_order_v2", {
        p_customer_name: name.trim(),
        p_phone: phone.trim(),
        p_delivery_address: address.trim(),
        p_township: township.trim(),
        p_city: city.trim(),
        p_note: note.trim(),
        p_items: orderItems,
        p_points_to_redeem: validPoints,
      });

      if (orderError) throw orderError;

      const orderId =
        typeof data === "string"
          ? data
          : data?.order_id || data?.id || data?.[0]?.order_id;

      if (!orderId) {
        throw new Error("အော်ဒါနံပါတ် မရရှိပါ။");
      }

      localStorage.removeItem("pyinsara-cart");
      router.push(`/orders/${orderId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "အော်ဒါတင်ရာတွင် အမှားဖြစ်နေပါသည်။");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#fff8eb] px-4 py-10">
      <div className="mx-auto max-w-4xl">
        <header className="mb-8 text-center">
          <p className="text-sm font-bold tracking-widest text-amber-700">
            PYINSARA CHECKOUT
          </p>
          <h1 className="mt-2 text-3xl font-extrabold text-[#8f1721]">
            အော်ဒါတင်ရန်
          </h1>
          <div className="mx-auto mt-3 h-1 w-20 rounded-full bg-amber-400" />
        </header>

        {items.length === 0 ? (
          <section className="rounded-2xl bg-white p-8 text-center shadow-sm">
            <p>ဈေးခြင်းတောင်းထဲတွင် ပစ္စည်းမရှိပါ။</p>
            <Link href="/cart" className="mt-4 inline-block font-bold text-[#991b25]">
              ဈေးခြင်းသို့ ပြန်သွားရန်
            </Link>
          </section>
        ) : (
          <div className="space-y-6">
            <section className="rounded-2xl border border-amber-200 bg-white p-6 shadow-sm">
              <h2 className="mb-5 border-b border-amber-100 pb-3 text-xl font-extrabold text-[#8f1721]">
                📦 ပို့ဆောင်ရန် အချက်အလက်
              </h2>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="text-sm font-bold">
                  အမည်
                  <input className="mt-2" value={name} onChange={(e) => setName(e.target.value)} />
                </label>
                <label className="text-sm font-bold">
                  ဖုန်းနံပါတ်
                  <input className="mt-2" value={phone} onChange={(e) => setPhone(e.target.value)} />
                </label>
                <label className="text-sm font-bold sm:col-span-2">
                  လိပ်စာအပြည့်အစုံ
                  <textarea className="mt-2" rows={3} value={address} onChange={(e) => setAddress(e.target.value)} />
                </label>
                <label className="text-sm font-bold">
                  မြို့နယ်
                  <input className="mt-2" value={township} onChange={(e) => setTownship(e.target.value)} />
                </label>
                <label className="text-sm font-bold">
                  မြို့
                  <input className="mt-2" value={city} onChange={(e) => setCity(e.target.value)} />
                </label>
                <label className="text-sm font-bold sm:col-span-2">
                  မှတ်ချက် (မဖြည့်လည်းရပါသည်)
                  <textarea className="mt-2" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
                </label>
              </div>
            </section>

            <section className="rounded-2xl border border-amber-200 bg-white p-6 shadow-sm">
              <h2 className="text-xl font-extrabold text-[#8f1721]">
                ⭐ Pyinsara Point
              </h2>
              <p className="mt-3 text-sm text-stone-600">
                လက်ကျန် Point: <strong className="text-[#991b25]">{balance.toLocaleString("en-US")} Point</strong>
              </p>
              <input
                className="mt-4"
                type="number"
                min="0"
                max={maxPoints}
                value={points}
                onChange={(e) => setPoints(Math.max(0, Number(e.target.value) || 0))}
              />
              <button
                type="button"
                onClick={() => setPoints(maxPoints)}
                className="mt-3 rounded-lg bg-amber-100 px-4 py-2 text-sm font-bold text-amber-900"
              >
                အများဆုံး Point သုံးမည်
              </button>
              <p className="mt-3 text-xs leading-5 text-stone-500">
                အများဆုံး {maxPoints.toLocaleString("en-US")} Point သုံးနိုင်ပါသည်။
                1 Point = 1 ကျပ်။ ပို့ဆောင်ခအတွက် Point အသုံးမပြုနိုင်ပါ။
              </p>
            </section>

            <section className="rounded-2xl border border-amber-200 bg-white p-6 shadow-sm">
              <h2 className="mb-5 text-xl font-extrabold text-[#8f1721]">
                💰 ငွေစာရင်း
              </h2>
              <div className="flex justify-between py-2 text-sm">
                <span>ပစ္စည်းတန်ဖိုး</span>
                <span className="font-bold">{money(subtotal)}</span>
              </div>
              <div className="flex justify-between py-2 text-sm">
                <span>ပို့ဆောင်ခ</span>
                <span className="font-bold">{money(deliveryFee)}</span>
              </div>
              <div className="flex justify-between py-2 text-sm">
                <span>Point လျှော့ငွေ</span>
                <span className="font-bold text-green-700">-{money(validPoints)}</span>
              </div>
              <div className="my-4 border-t-2 border-dashed border-amber-200" />
              <div className="flex items-center justify-between gap-3">
                <span className="text-lg font-extrabold">စုစုပေါင်း</span>
                <span className="text-2xl font-extrabold text-[#991b25]">
                  {money(total)}
                </span>
              </div>
            </section>

            {error && (
              <p className="rounded-xl bg-red-50 p-4 text-sm text-red-700">
                {error}
              </p>
            )}

            <button
              onClick={placeOrder}
              disabled={loading}
              className="w-full rounded-xl bg-[#991b25] py-4 text-lg font-extrabold text-white shadow-lg hover:bg-[#74121b] disabled:opacity-50"
            >
              {loading ? "အော်ဒါတင်နေပါသည်..." : "အော်ဒါအတည်ပြုတင်မည်"}
            </button>

            <Link href="/cart" className="block text-center text-sm font-bold text-[#991b25]">
              ← ဈေးခြင်းတောင်းသို့ ပြန်သွားရန်
            </Link>
          </div>
        )}
      </div>
    </main>
  );
}
