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

type PaymentSettings = {
  cod_enabled: boolean;
  wallet_enabled: boolean;
  transfer_account_name: string;
  transfer_account_holder: string;
  transfer_account_number: string;
  transfer_qr_url: string;
  transfer_instructions: string;
};

const defaultSettings: PaymentSettings = {
  cod_enabled: true,
  wallet_enabled: true,
  transfer_account_name: "",
  transfer_account_holder: "",
  transfer_account_number: "",
  transfer_qr_url: "",
  transfer_instructions: "",
};

type PaymentMethod = "cod" | "wallet" | "receipt";

export default function CheckoutPage() {
  const router = useRouter();

  const [items, setItems] = useState<CartItem[]>([]);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [note, setNote] = useState("");

  const [points, setPoints] = useState(0);
  const [pointsBalance, setPointsBalance] = useState(0);
  const [walletBalance, setWalletBalance] = useState(0);

  const [deliveryFee, setDeliveryFee] = useState(0);
  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethod>("cod");
  // Wallet တစ်စိတ်တစ်ပိုင်း သုံးသည့်ပမာဏနှင့် ကျန်ငွေ ပေးချေနည်းလမ်း
  const [walletAmount, setWalletAmount] = useState(0);
  const [remainderMethod, setRemainderMethod] =
    useState<"cod" | "receipt">("cod");
  const [settings, setSettings] =
    useState<PaymentSettings>(defaultSettings);

  const [receipt, setReceipt] = useState<File | null>(null);
  const [pendingOrderId, setPendingOrderId] = useState("");
  const [pendingUserId, setPendingUserId] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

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
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      const currentUser = sessionData.session?.user;

      if (sessionError || !currentUser) {
        setError("အကောင့်ဝင်ထားမှု မတွေ့ပါ။ Customer အကောင့်ဖြင့် ပြန်ဝင်ပြီး ထပ်ကြိုးစားပါ။");
        router.push("/login?next=/checkout");
        return;
      }

      const [
        { data: profile },
        { data: pointData },
        { data: walletData },
        { data: storeSettings },
      ] = await Promise.all([
        supabase
          .from("profiles")
          .select("*")
          .eq("id", currentUser.id)
          .maybeSingle(),

        supabase
          .from("customer_points")
          .select("balance")
          .eq("user_id", currentUser.id)
          .maybeSingle(),

        supabase
          .from("wallet_accounts")
          .select("balance_mmk")
          .eq("user_id", currentUser.id)
          .maybeSingle(),

        supabase
          .from("store_settings")
          .select(
            "delivery_fee_mmk,cod_enabled,wallet_enabled,transfer_account_name,transfer_account_holder,transfer_account_number,transfer_qr_url,transfer_instructions"
          )
          .eq("id", 1)
          .maybeSingle(),
      ]);

      if (profile) {
        setName(profile.full_name || "");
        setPhone(profile.phone || "");
        setAddress(profile.address || "");
      }

      setPointsBalance(Number(pointData?.balance || 0));
      setWalletBalance(Number(walletData?.balance_mmk || 0));
      setDeliveryFee(Number(storeSettings?.delivery_fee_mmk || 0));

      const loadedSettings: PaymentSettings = {
        cod_enabled: storeSettings?.cod_enabled ?? true,
        wallet_enabled: storeSettings?.wallet_enabled ?? true,
        transfer_account_name:
          storeSettings?.transfer_account_name || "",
        transfer_account_holder:
          storeSettings?.transfer_account_holder || "",
        transfer_account_number:
          storeSettings?.transfer_account_number || "",
        transfer_qr_url: storeSettings?.transfer_qr_url || "",
        transfer_instructions:
          storeSettings?.transfer_instructions || "",
      };

      setSettings(loadedSettings);
      setPaymentMethod(loadedSettings.cod_enabled ? "cod" : "receipt");
    }

    void loadCustomer();
  }, [router]);

  const subtotal = items.reduce(
    (sum, item) => sum + item.quantity * item.unit_price_mmk,
    0
  );

  const maxPoints = Math.min(
    pointsBalance,
    Math.floor(subtotal)
  );

  const validPoints = Math.min(
    Math.max(0, Math.floor(points || 0)),
    maxPoints
  );

  const totalBeforeWallet = Math.max(
    0,
    subtotal + deliveryFee - validPoints
  );

  // Wallet မှ သုံးနိုင်သော အများဆုံးပမာဏ (လက်ကျန်နှင့် စုစုပေါင်းအနက် နည်းရာ)။
  // place_order_v3 ၏ p_wallet_to_use သည် ပမာဏဖြစ်ပြီး p_external_method
  // သီးခြားရှိသောကြောင့် တစ်စိတ်တစ်ပိုင်း Wallet + ကျန်ငွေ COD/ငွေလွှဲကို
  // ထောက်ပံ့သည်ဟု ယူဆသည်။
  const maxWallet = Math.min(walletBalance, totalBeforeWallet);
  const validWallet =
    paymentMethod === "wallet"
      ? Math.min(Math.max(0, Math.floor(walletAmount || 0)), maxWallet)
      : 0;

  const externalDue = Math.max(
    0,
    totalBeforeWallet - validWallet
  );

  const needsReceipt =
    externalDue > 0 &&
    (paymentMethod === "receipt" ||
      (paymentMethod === "wallet" && remainderMethod === "receipt"));
  const remainderIsCod =
    externalDue > 0 &&
    (paymentMethod === "cod" ||
      (paymentMethod === "wallet" && remainderMethod === "cod"));

  const money = (value: number) =>
    new Intl.NumberFormat("en-US").format(Math.round(value)) +
    " ကျပ်";

  useEffect(() => {
    setWalletAmount((prev) => Math.min(prev, maxWallet));
  }, [maxWallet]);

  function useMaximumPoints() {
    setPoints(maxPoints);
  }

  async function copyText(value: string) {
    if (!value) return;

    try {
      await navigator.clipboard.writeText(value);
      setNotice("Copy ကူးယူပြီးပါပြီ။");
    } catch {
      setError("Copy ကူးယူ၍ မရပါ။");
    }
  }

  async function submitReceipt(orderId: string, userId: string) {
    if (!receipt) {
      throw new Error("ငွေလွှဲပြေစာပုံ ရွေးချယ်ပေးပါ။");
    }

    if (
      !["image/jpeg", "image/png", "image/webp"].includes(receipt.type) ||
      receipt.size > 5 * 1024 * 1024
    ) {
      throw new Error("JPG, PNG, WebP ပုံသာရပြီး 5MB အောက် ဖြစ်ရပါမယ်။");
    }

    const ext = receipt.name.split(".").pop()?.toLowerCase() || "jpg";
    const filePath = `${userId}/${orderId}/${crypto.randomUUID()}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from("payment-proofs")
      .upload(filePath, receipt, {
        contentType: receipt.type,
        upsert: false,
      });

    if (uploadError) {
      throw new Error("ပြေစာ Upload မအောင်မြင်ပါ။ " + uploadError.message);
    }

    // Network error ဖြစ်ပြီး Insert အောင်မြင်သွားခဲ့ပါက
    // ထပ်မံ proof တင်မိခြင်းကို ကာကွယ်ရန် စစ်ဆေးသည်။
    const { data: existingProof, error: checkError } = await supabase
      .from("payment_proofs")
      .select("id")
      .eq("order_id", orderId)
      .maybeSingle();

    if (checkError) {
      await supabase.storage.from("payment-proofs").remove([filePath]);
      throw new Error("ပြေစာအခြေအနေ စစ်ဆေးမရပါ။ " + checkError.message);
    }

    if (!existingProof) {
      const { error: insertError } = await supabase
        .from("payment_proofs")
        .insert({
          order_id: orderId,
          method: "Receipt",
          transaction_reference: null,
          proof_image_url: filePath,
          status: "pending_verification",
        });

      if (insertError) {
        await supabase.storage.from("payment-proofs").remove([filePath]);
        throw new Error("ပြေစာတင်မရပါ။ " + insertError.message);
      }
    }

    localStorage.removeItem("pyinsara-cart");
    router.push(`/orders/${orderId}`);
  }

  async function retryReceipt() {
    if (!pendingOrderId || !pendingUserId) return;

    setLoading(true);
    setError("");
    setNotice("");

    try {
      await submitReceipt(pendingOrderId, pendingUserId);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "ပြေစာတင်ရာတွင် အမှားဖြစ်နေပါသည်။"
      );
    } finally {
      setLoading(false);
    }
  }

  async function placeOrder() {
    setError("");
    setNotice("");

    if (
      !name.trim() ||
      !phone.trim() ||
      !address.trim()
    ) {
      setError("အမည်၊ ဖုန်းနှင့် လိပ်စာတို့ကို ဖြည့်ပါ။");
      return;
    }

    if (items.length === 0) {
      setError("ဈေးခြင်းတောင်းထဲတွင် ပစ္စည်းမရှိပါ။");
      return;
    }

    if (remainderIsCod && !settings.cod_enabled) {
      setError("COD ကို ယာယီပိတ်ထားပါသည်။ အခြားနည်းလမ်းကို ရွေးပါ။");
      return;
    }

    if (paymentMethod === "wallet") {
      if (!settings.wallet_enabled) {
        setError("Wallet ကို ယာယီပိတ်ထားပါသည်။");
        return;
      }

      if (validWallet <= 0 && totalBeforeWallet > 0) {
        setError("Wallet မှ သုံးမည့်ငွေပမာဏကို ထည့်ပါ။");
        return;
      }
    }

    if (needsReceipt && !receipt) {
      setError("ငွေလွှဲပြေစာပုံ တင်ပေးပါ။");
      return;
    }

    if (paymentMethod === "receipt" && externalDue <= 0) {
      setError("ကျန်ငွေမရှိပါ။ အခြားနည်းလမ်းကို ရွေးပါ။");
      return;
    }

    if (needsReceipt && (
      !["image/jpeg", "image/png", "image/webp"].includes(receipt?.type || "") ||
      (receipt?.size || 0) > 5 * 1024 * 1024
    )) {
      setError("JPG, PNG, WebP ပုံသာရပြီး 5MB အောက် ဖြစ်ရပါမယ်။");
      return;
    }

    setLoading(true);

    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      const currentUser = sessionData.session?.user;

      if (sessionError || !currentUser) {
        setError("အကောင့်ဝင်ထားမှု မတွေ့ပါ။ Customer အကောင့်ဖြင့် ပြန်ဝင်ပြီး ထပ်ကြိုးစားပါ။");
        router.push("/login?next=/checkout");
        return;
      }

      const orderItems = items.map((item) => ({
        product_id: item.product_id,
        variant_id: item.variant_id,
        quantity: item.quantity,
      }));

      const externalMethod =
        externalDue <= 0 ? "cod" : needsReceipt ? "bank_transfer" : "cod";

      const { data, error: orderError } = await supabase.rpc(
        "place_order_v3",
        {
          p_customer_name: name.trim(),
          p_phone: phone.trim(),
          p_delivery_address: address.trim(),
          p_township: "",
          p_city: "",
          p_note: note.trim(),
          p_items: orderItems,
          p_points_to_redeem: validPoints,
          p_wallet_to_use: validWallet,
          p_external_method: externalMethod,
        }
      );

      if (orderError) throw orderError;

      const orderId =
        typeof data === "string"
          ? data
          : data?.order_id || data?.id || data?.[0]?.order_id;

      if (!orderId) {
        throw new Error("အမှာစာနံပါတ် မရရှိပါ။ Admin ထံ ဆက်သွယ်ပါ။");
      }

      if (needsReceipt) {
        // Order ဖန်တီးပြီးပြီ။ ပြေစာတင်မအောင်မြင်လျှင်
        // အမှာစာအသစ်ထပ်မဖန်တီးဘဲ ဒီ ID ဖြင့် ပြန်တင်နိုင်မည်။
        setPendingOrderId(orderId);
        setPendingUserId(currentUser.id);

        await submitReceipt(orderId, currentUser.id);
      } else {
        localStorage.removeItem("pyinsara-cart");
        router.push(`/orders/${orderId}`);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "အမှာစာတင်ရာတွင် အမှားဖြစ်နေပါသည်။"
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto min-h-screen max-w-3xl bg-[#fffdf9] px-4 py-8 text-[#302326]">
      <h1 className="mb-6 text-2xl font-bold text-[#791e30]">
        အမှာစာတင်ရန်
      </h1>

      {items.length === 0 && !pendingOrderId ? (
        <section className="rounded-xl bg-white p-6 text-center shadow-sm">
          <p>ဈေးခြင်းတောင်းထဲတွင် ပစ္စည်းမရှိပါ။</p>
          <Link href="/cart" className="mt-4 inline-block text-[#791e30]">
            ဈေးခြင်းတောင်းသို့ ပြန်သွားရန်
          </Link>
        </section>
      ) : (
        <div className="space-y-5">
          {pendingOrderId && (
            <section className="rounded-xl border border-amber-300 bg-amber-50 p-5">
              <h2 className="font-bold text-amber-900">
                အမှာစာတင်ပြီးပါပြီ။ ပြေစာတင်ရန် ကျန်ရှိနေပါသည်။
              </h2>
              <p className="mt-2 break-all text-xs text-amber-800">
                Order ID: {pendingOrderId}
              </p>
              <p className="mt-2 text-sm text-amber-800">
                ပြေစာကို ပြန်ရွေးပြီး အောက်ပါခလုတ်ဖြင့် ထပ်တင်နိုင်ပါသည်။
              </p>
              <label className="mt-4 block cursor-pointer rounded-xl border border-dashed border-amber-400 bg-white p-4 text-center">
                <span className="font-bold text-[#791e30]">
                  {receipt ? receipt.name : "ပြေစာပုံ ပြန်ရွေးရန်"}
                </span>
                <span className="mt-1 block text-xs text-gray-500">
                  JPG / PNG / WebP · 5MB အောက်
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => setReceipt(e.target.files?.[0] || null)}
                />
              </label>
              {receipt && (
                <div className="mt-3 rounded-xl border border-[#E5D8C8] bg-white p-3">
                  <img src={URL.createObjectURL(receipt)} alt="ပြေစာ Preview" className="mx-auto max-h-64 w-auto rounded-lg object-contain" />
                  <p className="mt-2 text-center text-xs text-green-700">{receipt.name}</p>
                </div>
              )}
              <button
                type="button"
                disabled={loading || !receipt}
                onClick={retryReceipt}
                className="mt-3 w-full rounded-xl bg-[#791e30] p-3 font-bold text-white disabled:opacity-50"
              >
                {loading ? "ပြေစာတင်နေသည်..." : "ပြေစာပြန်တင်မည်"}
              </button>
            </section>
          )}

          {!pendingOrderId && (
            <>
              <section className="space-y-4 rounded-xl border border-[#eadcc5] bg-white p-5">
                <h2 className="text-lg font-bold">ပို့ဆောင်ရန် အချက်အလက်</h2>

                <label className="block text-sm font-semibold">
                  အမည်
                  <input
                    className="mt-1 w-full rounded-lg border p-3 font-normal"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>

                <label className="block text-sm font-semibold">
                  ဖုန်းနံပါတ်
                  <input
                    className="mt-1 w-full rounded-lg border p-3 font-normal"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </label>

                <label className="block text-sm font-semibold">
                  လိပ်စာအပြည့်အစုံ
                  <textarea
                    className="mt-1 w-full rounded-lg border p-3 font-normal"
                    rows={3}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                  />
                </label>

                <label className="block text-sm font-semibold">
                  မှတ်ချက် (မဖြည့်လည်းရပါသည်)
                  <textarea
                    className="mt-1 w-full rounded-lg border p-3 font-normal"
                    rows={2}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </label>
              </section>

              <section className="rounded-xl border border-[#eadcc5] bg-white p-5">
                <h2 className="mb-3 text-lg font-bold">Point အသုံးပြုရန်</h2>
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
                    onChange={(e) => setPoints(Math.max(0, Number(e.target.value)))}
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
                  အများဆုံး {maxPoints.toLocaleString("en-US")} Point သုံးနိုင်ပါသည်။ 1 Point = 1 ကျပ်
                </p>
              </section>

              <section className="rounded-xl border border-[#eadcc5] bg-white p-5">
                <h2 className="mb-3 text-lg font-bold">
                  ငွေပေးချေမည့်နည်းလမ်း
                </h2>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    disabled={!settings.cod_enabled}
                    onClick={() => setPaymentMethod("cod")}
                    className={`flex min-h-[104px] flex-col items-center justify-center gap-2 rounded-xl border px-2 py-3 text-center transition ${
                      paymentMethod === "cod"
                        ? "border-[#791e30] bg-[#791e30] text-white shadow-sm"
                        : "border-[#b99558] bg-[#fffaf0] text-[#302326]"
                    } ${!settings.cod_enabled ? "cursor-not-allowed opacity-40" : ""}`}
                  >
                    <span className="text-2xl">🚚</span>
                    <span className="text-xs font-bold leading-5">ပစ္စည်းရောက်<br/>ငွေချေ</span>
                    {!settings.cod_enabled && <span className="text-[10px]">ယာယီပိတ်ထား</span>}
                  </button>

                  <button
                    type="button"
                    disabled={!settings.wallet_enabled || walletBalance <= 0}
                    onClick={() => {
                      setPaymentMethod("wallet");
                      setWalletAmount(maxWallet);
                      if (!settings.cod_enabled) setRemainderMethod("receipt");
                    }}
                    className={`flex min-h-[104px] flex-col items-center justify-center gap-2 rounded-xl border px-2 py-3 text-center transition ${
                      paymentMethod === "wallet"
                        ? "border-[#791e30] bg-[#791e30] text-white shadow-sm"
                        : "border-[#b99558] bg-[#fffaf0] text-[#302326]"
                    } ${!settings.wallet_enabled || walletBalance <= 0 ? "cursor-not-allowed opacity-40" : ""}`}
                  >
                    <span className="text-2xl">👛</span>
                    <span className="text-xs font-bold">Wallet</span>
                    <span className="text-[10px] leading-4">လက်ကျန် {money(walletBalance)}</span>
                    {walletBalance > 0 && walletBalance < totalBeforeWallet && (
                      <span className="text-[10px] leading-4">တစ်စိတ်တစ်ပိုင်း သုံးနိုင်သည်</span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentMethod("receipt")}
                    className={`flex min-h-[104px] flex-col items-center justify-center gap-2 rounded-xl border px-2 py-3 text-center transition ${
                      paymentMethod === "receipt"
                        ? "border-[#791e30] bg-[#791e30] text-white shadow-sm"
                        : "border-[#b99558] bg-[#fffaf0] text-[#302326]"
                    }`}
                  >
                    <span className="text-2xl">🧾</span>
                    <span className="text-xs font-bold leading-5">ငွေလွှဲ<br/>ပြေစာတင်ရန်</span>
                  </button>
                </div>

                {paymentMethod === "wallet" && (
                  <div className="mt-4 space-y-4 rounded-xl border border-[#eadcc5] bg-[#fffaf5] p-4">
                    <h3 className="font-bold text-[#791e30]">
                      Wallet မှ သုံးမည့်ငွေပမာဏ
                    </h3>
                    <input
                      type="range"
                      min="0"
                      max={maxWallet}
                      step="100"
                      value={validWallet}
                      onChange={(e) => setWalletAmount(Number(e.target.value))}
                      className="w-full"
                    />
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min="0"
                        max={maxWallet}
                        step="1"
                        value={walletAmount}
                        onChange={(e) =>
                          setWalletAmount(
                            Math.min(
                              Math.max(0, Number(e.target.value) || 0),
                              maxWallet
                            )
                          )
                        }
                        className="min-w-0 flex-1 rounded-lg border p-3"
                      />
                      <button
                        type="button"
                        onClick={() => setWalletAmount(maxWallet)}
                        className="shrink-0 rounded-lg bg-amber-100 px-3 py-3 text-sm font-semibold text-amber-900"
                      >
                        အများဆုံးသုံးမည်
                      </button>
                    </div>
                    <p className="text-sm text-gray-600">
                      Wallet မှ {money(validWallet)} သုံးမည်။
                      {externalDue > 0
                        ? ` ကျန်ငွေ ${money(externalDue)} ကို အောက်ပါနည်းလမ်းဖြင့် ပေးချေပါ။`
                        : " ကျန်ငွေ မရှိပါ။"}
                    </p>
                    {externalDue > 0 && (
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={!settings.cod_enabled}
                          onClick={() => setRemainderMethod("cod")}
                          className={`rounded-xl border px-3 py-3 text-sm font-bold ${
                            remainderMethod === "cod"
                              ? "border-[#791e30] bg-[#791e30] text-white"
                              : "border-[#b99558] bg-white"
                          } ${!settings.cod_enabled ? "cursor-not-allowed opacity-40" : ""}`}
                        >
                          ကျန်ငွေ COD
                          {!settings.cod_enabled && (
                            <span className="block text-[10px]">ယာယီပိတ်ထား</span>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setRemainderMethod("receipt")}
                          className={`rounded-xl border px-3 py-3 text-sm font-bold ${
                            remainderMethod === "receipt"
                              ? "border-[#791e30] bg-[#791e30] text-white"
                              : "border-[#b99558] bg-white"
                          }`}
                        >
                          ကျန်ငွေ ငွေလွှဲပြေစာ
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {needsReceipt && (
                  <div className="mt-4 space-y-4 rounded-xl border border-[#eadcc5] bg-[#fffaf5] p-4">
                    <h3 className="font-bold text-[#791e30]">
                      ငွေလွှဲအချက်အလက်
                    </h3>

                    {settings.transfer_account_name && (
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs text-gray-500">အကောင့်အမည်</p>
                          <p className="break-words font-semibold">
                            {settings.transfer_account_name}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyText(settings.transfer_account_name)}
                          className="shrink-0 rounded-lg border border-[#b99558] px-3 py-2 text-xs font-bold text-[#791e30]"
                        >
                          Copy
                        </button>
                      </div>
                    )}

                    {settings.transfer_account_holder && (
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs text-gray-500">အကောင့်ပိုင်ရှင်</p>
                          <p className="break-words font-semibold">
                            {settings.transfer_account_holder}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyText(settings.transfer_account_holder)}
                          className="shrink-0 rounded-lg border border-[#b99558] px-3 py-2 text-xs font-bold text-[#791e30]"
                        >
                          Copy
                        </button>
                      </div>
                    )}

                    {settings.transfer_account_number && (
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs text-gray-500">အကောင့်နံပါတ်</p>
                          <p className="break-all font-bold text-[#791e30]">
                            {settings.transfer_account_number}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyText(settings.transfer_account_number)}
                          className="shrink-0 rounded-lg border border-[#b99558] px-3 py-2 text-xs font-bold text-[#791e30]"
                        >
                          Copy
                        </button>
                      </div>
                    )}

                    {settings.transfer_qr_url && (
                      <div className="rounded-xl border bg-white p-3 text-center">
                        <p className="mb-2 text-xs font-bold text-gray-500">
                          ငွေလွှဲ QR Code
                        </p>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={settings.transfer_qr_url}
                          alt="Payment QR Code"
                          className="mx-auto max-h-64 max-w-full object-contain"
                        />
                      </div>
                    )}

                    {settings.transfer_instructions && (
                      <div className="rounded-lg bg-white p-3 text-sm leading-6">
                        {settings.transfer_instructions}
                      </div>
                    )}

                    {!settings.transfer_account_name &&
                      !settings.transfer_account_number &&
                      !settings.transfer_qr_url && (
                        <p className="text-sm text-amber-700">
                          ငွေလွှဲအချက်အလက် မသတ်မှတ်ရသေးပါ။ Admin ထံ ဆက်သွယ်ပါ။
                        </p>
                      )}

                    <div>
                      <label className="mb-2 block text-sm font-bold">
                        ငွေလွှဲပြေစာ ပုံတင်ရန်
                      </label>
                      <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#d9c49e] bg-white p-6 text-center">
                        <span className="text-3xl text-[#a47b40]">⇧</span>
                        <span className="mt-2 text-sm font-bold text-[#791e30]">
                          {receipt ? receipt.name : "ပြေစာပုံ ရွေးချယ်ရန်"}
                        </span>
                        <span className="mt-1 text-xs text-gray-400">
                          JPG / PNG / WebP · 5MB အောက်
                        </span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="hidden"
                          onChange={(e) => setReceipt(e.target.files?.[0] || null)}
                        />
                      </label>
                      {receipt && (
                        <div className="mt-3 rounded-xl border border-[#E5D8C8] bg-white p-3">
                          <img src={URL.createObjectURL(receipt)} alt="ပြေစာ Preview" className="mx-auto max-h-64 w-auto rounded-lg object-contain" />
                          <p className="mt-2 text-center text-xs text-green-700">{receipt.name}</p>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </section>

              <section className="rounded-xl border border-[#eadcc5] bg-white p-5">
                <h2 className="mb-4 text-lg font-bold">ငွေစာရင်း</h2>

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
                  <span className="text-[#791e30]">{money(externalDue)}</span>
                </div>

                {paymentMethod === "wallet" && externalDue <= 0 && (
                  <p className="mt-3 rounded-lg bg-green-50 p-3 text-sm font-semibold text-green-700">
                    Wallet မှ အပြည့်ပေးချေမည်။
                  </p>
                )}
                {paymentMethod === "wallet" && externalDue > 0 && (
                  <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm font-semibold text-amber-800">
                    Wallet မှ {money(validWallet)} ပေးချေပြီး ကျန်ငွေ{" "}
                    {money(externalDue)} ကို{" "}
                    {remainderMethod === "receipt"
                      ? "ငွေလွှဲပြေစာဖြင့်"
                      : "COD (ပစ္စည်းရောက်ငွေချေ) ဖြင့်"}{" "}
                    ပေးချေမည်။
                  </p>
                )}
              </section>
            </>
          )}

          {error && (
            <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
              {error}
            </p>
          )}

          {notice && (
            <p className="rounded-lg bg-green-50 p-3 text-sm text-green-700">
              {notice}
            </p>
          )}

          {!pendingOrderId && (
            <button
              onClick={placeOrder}
              disabled={loading}
              className="w-full rounded-lg bg-[#791e30] px-5 py-4 font-bold text-white disabled:opacity-50"
            >
              {loading ? "အမှာစာတင်နေပါသည်..." : "အမှာစာအတည်ပြုတင်မည်"}
            </button>
          )}

          {!pendingOrderId && (
            <Link href="/cart" className="block text-center text-sm text-gray-600">
              ဈေးခြင်းတောင်းသို့ ပြန်သွားရန်
            </Link>
          )}
        </div>
      )}
    </main>
  );
}
