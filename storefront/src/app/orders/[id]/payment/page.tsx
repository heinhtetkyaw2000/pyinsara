"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import OwlLoader from "@/components/owl-loader";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

type Order = {
  id: string;
  order_number: string;
  total_mmk: number;
  payment_status: string;
  status: string;
};

export default function PaymentPage() {
  const params = useParams();
  const router = useRouter();
  const orderId = String(params.id);

  const [order, setOrder] = useState<Order | null>(null);
  const [method, setMethod] = useState("KBZPay");
  const [reference, setReference] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    async function loadOrder() {
      const { data: auth } = await supabase.auth.getUser();

      if (!auth.user) {
        router.push("/login");
        return;
      }

      const { data, error: queryError } = await supabase
        .from("orders")
        .select("id, order_number, total_mmk, payment_status, status")
        .eq("id", orderId)
        .eq("user_id", auth.user.id)
        .maybeSingle();

      if (queryError || !data) {
        setError("အော်ဒါကို ရှာမတွေ့ပါ။");
      } else {
        setOrder(data as Order);
      }
    }

    loadOrder();
  }, [orderId, router]);

  const money = (value: number) =>
    new Intl.NumberFormat("en-US").format(Number(value || 0)) + " ကျပ်";

  async function submitProof() {
    setError("");

    if (!order) return;

    if (order.payment_status === "paid") {
      setError("ဤအော်ဒါအတွက် ငွေပေးချေပြီးဖြစ်ပါသည်။");
      return;
    }

    if (!reference.trim()) {
      setError("ငွေလွှဲ Transaction နံပါတ်ကို ဖြည့်ပါ။");
      return;
    }

    if (!file) {
      setError("ငွေလွှဲ Screenshot ကို ရွေးချယ်ပါ။");
      return;
    }

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("JPG, PNG သို့မဟုတ် WEBP ပုံဖိုင်သာ တင်နိုင်ပါသည်။");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setError("ပုံဖိုင်အရွယ်အစား 5MB ထက် မကျော်ရပါ။");
      return;
    }

    setLoading(true);

    try {
      const { data: auth } = await supabase.auth.getUser();

      if (!auth.user) {
        router.push("/login");
        return;
      }

      const extension = file.name.split(".").pop()?.toLowerCase() || "jpg";
      const filePath = `${auth.user.id}/${order.id}/${Date.now()}.${extension}`;

      const { error: uploadError } = await supabase.storage
        .from("payment-proofs")
        .upload(filePath, file, {
          contentType: file.type,
          upsert: false,
        });

      if (uploadError) throw uploadError;

      const { error: insertError } = await supabase
        .from("payment_proofs")
        .insert({
          order_id: order.id,
          method,
          transaction_reference: reference.trim(),
          proof_image_url: filePath,
          status: "pending_verification",
        });

      if (insertError) {
        await supabase.storage.from("payment-proofs").remove([filePath]);
        throw insertError;
      }

      router.push(`/orders/${order.id}`);
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "ငွေလွှဲအထောက်အထား တင်ရာတွင် အမှားဖြစ်နေပါသည်။"
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto min-h-screen max-w-2xl px-4 py-8">
      <h1 className="mb-6 text-2xl font-bold text-red-700">
        ငွေပေးချေမှု အထောက်အထားတင်ရန်
      </h1>

      {!order ? (
        error ? (
          <p className="text-center text-red-600">{error}</p>
        ) : (
          <OwlLoader className="!min-h-[180px]" />
        )
      ) : (
        <div className="space-y-5">
          <section className="rounded-xl border bg-white p-5">
            <p className="text-sm text-gray-500">အော်ဒါနံပါတ်</p>
            <p className="font-bold">{order.order_number}</p>
            <p className="mt-3 text-sm text-gray-500">ပေးချေရမည့်ငွေ</p>
            <p className="text-2xl font-bold text-red-700">
              {money(order.total_mmk)}
            </p>
          </section>

          <section className="space-y-4 rounded-xl border bg-white p-5">
            <label className="block">
              ငွေလွှဲနည်း
              <select
                className="mt-1 w-full rounded-lg border p-3"
                value={method}
                onChange={(e) => setMethod(e.target.value)}
              >
                <option value="KBZPay">KBZPay</option>
                <option value="WavePay">WavePay</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Other">အခြားနည်းလမ်း</option>
              </select>
            </label>

            <label className="block">
              Transaction နံပါတ်
              <input
                className="mt-1 w-full rounded-lg border p-3"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="ငွေလွှဲနံပါတ် ဖြည့်ပါ"
              />
            </label>

            <label className="block">
              ငွေလွှဲ Screenshot
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="mt-2 block w-full rounded-lg border p-3"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
              />
              <span className="mt-1 block text-xs text-gray-500">
                JPG, PNG, WEBP ဖိုင်၊ 5MB အများဆုံး
              </span>
            </label>

            {file && (
              <div className="mt-3 rounded-xl border border-[#E5D8C8] bg-white p-3">
                <img src={URL.createObjectURL(file)} alt="ငွေလွှဲပြေစာ Preview" className="mx-auto max-h-72 w-auto rounded-lg object-contain" />
                <p className="mt-2 text-center text-xs text-green-700">{file.name}</p>
              </div>
            )}
          </section>

          {error && (
            <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
              {error}
            </p>
          )}

          <button
            onClick={submitProof}
            disabled={loading || order.payment_status === "paid" || order.status === "cancelled"}
            className="w-full rounded-lg bg-red-700 px-5 py-4 font-bold text-white disabled:opacity-50"
          >
            {loading ? "တင်နေပါသည်..." : "ငွေလွှဲအထောက်အထား တင်မည်"}
          </button>
        </div>
      )}
    </main>
  );
}
