"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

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
  const [pointsBalance, setPointsBalance] = useState(0);
  const [walletBalance, setWalletBalance] = useState(0);
  const [walletToUse, setWalletToUse] = useState(0);

  const [deliveryFee, setDeliveryFee] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState("cod");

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

      const [
        { data: profile },
        { data: pointData },
        { data: walletData },
        { data: settings },
      ] = await Promise.all([
        supabase
          .from("profiles")
          .select("*")
          .eq("id", auth.user.id)
          .maybeSingle(),

        supabase
          .from("customer_points")
          .select("balance")
          .eq("user_id", auth.user.id)
          .maybeSingle(),

        supabase
          .from("wallet_accounts")
          .select("balance_mmk")
          .eq("user_id", auth.user.id)
          .maybeSingle(),

        supabase
          .from("store_settings")
          .select("delivery_fee_mmk")
          .eq("id", 1)
          .maybeSingle(),
      ]);

      if (profile) {
        setName(profile.full_name || "");
        setPhone(profile.phone || "");
        setAddress(profile.address || "");
        setTownship(profile.township || "");
        setCity(profile.city || "");
      }

      setPointsBalance(Number(pointData?.balance || 0));
      setWalletBalance(Number(walletData?.balance_mmk || 0));
      setDeliveryFee(Number(settings?.delivery_fee_mmk || 0));
    }

    loadCustomer();
  }, [router]);

  const subtotal = items.reduce(
    (sum, item) =>
      sum + item.quantity * item.unit_price_mmk,
    0
  );

  // Point redemption: maximum 100% of product subtotal.
  // Delivery fee is excluded.
  const maxPoints = Math.min(
    pointsBalance,
    Math.floor(subtotal)
  );

  const validPoints = Math.min(
    Math.max(0, Math.floor(points || 0)),
    maxPoints
  );

  const totalBeforeWallet =
    Math.max(0, subtotal + deliveryFee - validPoints);

  // Wallet can cover all or part of the remaining amount.
  const maxWallet = Math.min(
    walletBalance,
    Math.floor(totalBeforeWallet)
  );

  const validWallet = Math.min(
    Math.max(0, Math.floor(walletToUse || 0)),
    maxWallet
  );

  const externalDue = Math.max(
    0,
    totalBeforeWallet - validWallet
  );

  const money = (value: number) =>
    new Intl.NumberFormat("en-US").format(value) + " ကျပ်";

  function useMaximumPoints() {
    setPoints(maxPoints);
  }

  function useMaximumWallet() {
    setWalletToUse(maxWallet);
  }

  async function placeOrder() {
    setError("");

    if (
      !name.trim() ||
      !phone.trim() ||
      !address.trim() ||
      !township.trim() ||
      !city.trim()
    ) {
      setError(
        "အမည်၊ ဖုန်း၊ လိပ်စာ၊ မြို့နယ်နှင့် မြို့တို့ကို ဖြည့်ပါ။"
      );
      return;
    }

    if (items.length === 0) {
      setError("ဈေးခြင်းတောင်းထဲတွင် ပစ္စည်းမရှိပါ။");
      return;
    }

    if (validWallet > walletBalance) {
      setError("Wallet လက်ကျန်ငွေ မလုံလောက်ပါ။");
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

      const { data, error: orderError } = await supabase.rpc(
        "place_order_v3",
        {
          p_customer_name: name.trim(),
          p_phone: phone.trim(),
          p_delivery_address: address.trim(),
          p_township: township.trim(),
          p_city: city.trim(),
          p_note: note.trim(),
          p_items: orderItems,
          p_points_to_redeem: validPoints,
          p_wallet_to_use: validWallet,
          p_external_method:
            externalDue > 0 ? paymentMethod : "cod",
        }
      );

      if (orderError) {
        throw orderError;
      }

      const orderId =
        typeof data === "string"
          ? data
          : data?.order_id ||
            data?.id ||
            data?.[0]?.order_id;

      if (!orderId) {
        throw new Error(
          "အော်ဒါနံပါတ် မရရှိပါ။ Admin ထံ စစ်ဆေးပေးရန် ဆက်သွယ်ပါ။"
        );
      }

      localStorage.removeItem("pyinsara-cart");
      router.push(`/orders/${orderId}`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "အော်ဒါတင်ရာတွင် အမှားဖြစ်နေပါသည်။"
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto min-h-screen max-w-3xl px-4 py-8">
      <h1 className="mb-6 text-2xl font-bold text-red-700">
        အော်ဒါတင်ရန်
      </h1>

      {items.length === 0 ? (
        <section className="rounded-xl bg-white p-6 text-center shadow-sm">
          <p>ဈေးခြင်းတောင်းထဲတွင် ပစ္စည်းမရှိပါ။</p>
          <Link
            href="/cart"
            className="mt-4 inline-block text-red-700"
          >
            ဈေးခြင်းတောင်းသို့ ပြန်သွားရန်
          </Link>
        </section>
      ) : (
        <div className="space-y-5">
          <section className="space-y-4 rounded-xl border bg-white p-5">
            <h2 className="text-lg font-bold">
              ပို့ဆောင်ရန် အချက်အလက်
            </h2>

            <label className="block">
              အမည်
              <input
                className="mt-1 w-full rounded-lg border p-3"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>

            <label className="block">
              ဖုန်းနံပါတ်
              <input
                className="mt-1 w-full rounded-lg border p-3"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </label>

            <label className="block">
              လိပ်စာအပြည့်အစုံ
              <textarea
                className="mt-1 w-full rounded-lg border p-3"
                rows={3}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              />
            </label>

            <label className="block">
              မြို့နယ်
              <input
                className="mt-1 w-full rounded-lg border p-3"
                value={township}
                onChange={(e) => setTownship(e.target.value)}
              />
            </label>

            <label className="block">
              မြို့
              <input
                className="mt-1 w-full rounded-lg border p-3"
                value={city}
                onChange={(e) => setCity(e.target.value)}
              />
            </label>

            <label className="block">
              မှတ်ချက် (မဖြည့်လည်းရပါသည်)
              <textarea
                className="mt-1 w-full rounded-lg border p-3"
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
          </section>

          <section className="rounded-xl border bg-white p-5">
            <h2 className="mb-3 text-lg font-bold">
              Point အသုံးပြုရန်
            </h2>

            <p className="mb-2 text-sm text-gray-600">
              လက်ကျန် Point: {pointsBalance.toLocaleString("en-US")} Point
            </p>

            <div className="flex gap-2">
              <input
                type="number"
                min="0"
                max={maxPoints}
                className="min-w-0 flex-1 rounded-lg border p-3"
                value={points}
                onChange={(e) =>
                  setPoints(Math.max(0, Number(e.target.value)))
                }
              />

              <button
                type="button"
                onClick={useMaximumPoints}
                className="rounded-lg bg-amber-100 px-3 font-semibold text-amber-900"
              >
                အများဆုံးသုံးမည်
              </button>
            </div>

            <p className="mt-2 text-xs text-gray-500">
              အများဆုံး {maxPoints.toLocaleString("en-US")} Point သုံးနိုင်ပါသည်။
              1 Point = 1 ကျပ်
            </p>
          </section>

          <section className="rounded-xl border bg-white p-5">
            <h2 className="mb-3 text-lg font-bold">
              Wallet အသုံးပြုရန်
            </h2>

            <p className="mb-2 text-sm text-gray-600">
              Wallet လက်ကျန်: {money(walletBalance)}
            </p>

            <div className="flex gap-2">
              <input
                type="number"
                min="0"
                max={maxWallet}
                className="min-w-0 flex-1 rounded-lg border p-3"
                value={walletToUse}
                onChange={(e) =>
                  setWalletToUse(Math.max(0, Number(e.target.value)))
                }
              />

              <button
                type="button"
                onClick={useMaximumWallet}
                className="rounded-lg bg-amber-100 px-3 font-semibold text-amber-900"
              >
                အများဆုံးသုံးမည်
              </button>
            </div>

            <p className="mt-2 text-xs text-gray-500">
              ဒီအော်ဒါတွင် Wallet မှ အများဆုံး {money(maxWallet)} အသုံးပြုနိုင်ပါသည်။
            </p>
          </section>

          {externalDue > 0 && (
            <section className="rounded-xl border bg-white p-5">
              <h2 className="mb-3 text-lg font-bold">
                ကျန်ငွေပေးချေမည့်နည်းလမ်း
              </h2>

              <div className="space-y-3">
                {[
                  { value: "cod", label: "ပစ္စည်းရောက်မှ ငွေချေ (COD)" },
                  { value: "kpay", label: "KBZPay" },
                  { value: "wavepay", label: "WavePay" },
                  { value: "bank_transfer", label: "ဘဏ်ငွေလွှဲ" },
                ].map((method) => (
                  <label
                    key={method.value}
                    className="flex cursor-pointer items-center gap-3 rounded-lg border p-3"
                  >
                    <input
                      type="radio"
                      name="paymentMethod"
                      value={method.value}
                      checked={paymentMethod === method.value}
                      onChange={() => setPaymentMethod(method.value)}
                    />
                    <span>{method.label}</span>
                  </label>
                ))}
              </div>
            </section>
          )}

          <section className="rounded-xl border bg-white p-5">
            <h2 className="mb-4 text-lg font-bold">
              ငွေစာရင်း
            </h2>

            <div className="flex justify-between">
              <span>ပစ္စည်းတန်ဖိုး</span>
              <span>{money(subtotal)}</span>
            </div>

            <div className="mt-2 flex justify-between">
              <span>ပို့ဆောင်ခ</span>
              <span>{money(deliveryFee)}</span>
            </div>

            <div className="mt-2 flex justify-between">
              <span>Point လျှော့ငွေ</span>
              <span>-{money(validPoints)}</span>
            </div>

            <div className="mt-2 flex justify-between">
              <span>Wallet မှ ပေးချေငွေ</span>
              <span>-{money(validWallet)}</span>
            </div>

            <div className="my-4 border-t" />

            <div className="flex justify-between text-lg font-bold">
              <span>ကျန်ငွေ</span>
              <span className="text-red-700">
                {money(externalDue)}
              </span>
            </div>

            {externalDue === 0 && (
              <p className="mt-3 rounded-lg bg-green-50 p-3 text-sm font-semibold text-green-700">
                Wallet နှင့် Point ဖြင့် အပြည့်ပေးချေပြီးပါပြီ။
              </p>
            )}
          </section>

          {error && (
            <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
              {error}
            </p>
          )}

          <button
            onClick={placeOrder}
            disabled={loading}
            className="w-full rounded-lg bg-red-700 px-5 py-4 font-bold text-white disabled:opacity-50"
          >
            {loading
              ? "အော်ဒါတင်နေပါသည်..."
              : "အော်ဒါအတည်ပြုတင်မည်"}
          </button>

          <Link
            href="/cart"
            className="block text-center text-sm text-gray-600"
          >
            ဈေးခြင်းတောင်းသို့ ပြန်သွားရန်
          </Link>
        </div>
      )}
    </main>
  );
}
