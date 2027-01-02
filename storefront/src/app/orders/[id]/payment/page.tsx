"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import OwlLoader from "@/components/owl-loader";

type Order = {
  id: string; order_number: string; total_mmk: number;
  payment_status: string; status: string; payment_method?: string | null;
  [key: string]: unknown;
};
type Proof = {
  id: string; method?: string | null;
  transaction_reference?: string | null; status?: string | null;
  created_at?: string | null;
};
type TransferSettings = {
  transfer_account_name: string; transfer_account_holder: string;
  transfer_account_number: string; transfer_qr_url: string;
  transfer_instructions: string;
};

function isMissingColumn(error: { code?: string; message?: string } | null) {
  if (!error) return false;
  const m = (error.message || "").toLowerCase();
  return error.code === "42703" || error.code === "PGRST204" ||
    m.includes("could not find") || m.includes("schema cache") ||
    (m.includes("column") && m.includes("does not exist"));
}
const numField = (row: Order, keys: string[]) => {
  for (const k of keys) {
    const v = Number(row[k]);
    if (row[k] != null && Number.isFinite(v) && v > 0) return v;
  }
  return 0;
};

export default function PaymentPage() {
  const params = useParams();
  const router = useRouter();
  const orderId = String(params.id);
  const [order, setOrder] = useState<Order | null>(null);
  const [existingProof, setExistingProof] = useState<Proof | null>(null);
  const [settings, setSettings] = useState<TransferSettings | null>(null);
  const [method, setMethod] = useState("KBZPay");
  const [reference, setReference] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const submitGuard = useRef(false);
  const idemKeyRef = useRef("");

  useEffect(() => {
    async function loadOrder() {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) { router.push("/login"); return; }
      // Own order only; "*" picks up optional wallet/points columns if present.
      const { data, error: queryError } = await supabase
        .from("orders").select("*")
        .eq("id", orderId).eq("user_id", auth.user.id).maybeSingle();
      if (queryError || !data) { setError("အော်ဒါကို ရှာမတွေ့ပါ။"); return; }
      setOrder(data as Order);
      const [{ data: proofs }, { data: storeSettings }] = await Promise.all([
        supabase.from("payment_proofs").select("*").eq("order_id", orderId),
        supabase.from("store_settings")
          .select("transfer_account_name,transfer_account_holder,transfer_account_number,transfer_qr_url,transfer_instructions")
          .eq("id", 1).maybeSingle(),
      ]);
      const pending = ((proofs || []) as Proof[])
        .filter((p) => p.status === "pending_verification")
        .sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")))[0];
      if (pending) setExistingProof(pending);
      if (storeSettings) setSettings({
        transfer_account_name: storeSettings.transfer_account_name || "",
        transfer_account_holder: storeSettings.transfer_account_holder || "",
        transfer_account_number: storeSettings.transfer_account_number || "",
        transfer_qr_url: storeSettings.transfer_qr_url || "",
        transfer_instructions: storeSettings.transfer_instructions || "",
      });
    }
    void loadOrder();
  }, [orderId, router]);

  const money = (value: number) =>
    new Intl.NumberFormat("en-US").format(Number(value || 0)) + " ကျပ်";
  const walletPaid = order ? numField(order, ["wallet_amount_mmk", "wallet_amount", "wallet_used_mmk", "wallet_deduction_mmk"]) : 0;
  const pointsPaid = order ? numField(order, ["points_discount_mmk", "points_amount_mmk", "points_used_mmk"]) : 0;
  const due = order ? Math.max(0, Number(order.total_mmk || 0) - walletPaid - pointsPaid) : 0;
  const blocked = !order ? ""
    : order.payment_status === "paid" ? "ဤအော်ဒါအတွက် ငွေပေးချေပြီးဖြစ်ပါသည်။"
    : order.status === "cancelled" ? "ပယ်ဖျက်ထားသော အမှာစာအတွက် ငွေလွှဲအထောက်အထား တင်မရပါ။"
    : order.payment_method === "cod" ? "ပစ္စည်းရောက်ငွေချေ (COD) အမှာစာဖြစ်ပါသည်။ ငွေလွှဲအထောက်အထား တင်ရန် မလိုပါ။"
    : order.payment_status === "refunded" || order.payment_status === "refund_pending"
      ? "ငွေပြန်အမ်းမှု လုပ်ဆောင်နေသော အမှာစာဖြစ်ပါသည်။"
    : due <= 0 ? "ကျန်ငွေ မရှိပါ။ ငွေလွှဲအထောက်အထား တင်ရန် မလိုပါ။" : "";

  async function submitProof() {
    if (submitGuard.current) return;
    setError("");
    if (!order || blocked || existingProof) { if (blocked) setError(blocked); return; }
    if (!reference.trim()) { setError("ငွေလွှဲ Transaction နံပါတ်ကို ဖြည့်ပါ။"); return; }
    if (!file) { setError("ငွေလွှဲ Screenshot ကို ရွေးချယ်ပါ။"); return; }
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("JPG, PNG သို့မဟုတ် WEBP ပုံဖိုင်သာ တင်နိုင်ပါသည်။"); return;
    }
    if (file.size > 5 * 1024 * 1024) { setError("ပုံဖိုင်အရွယ်အစား 5MB ထက် မကျော်ရပါ။"); return; }
    submitGuard.current = true;
    setLoading(true);
    try {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) { router.push("/login"); return; }
      const { data: proofs } = await supabase
        .from("payment_proofs").select("*").eq("order_id", order.id);
      const pending = ((proofs || []) as Proof[]).find((p) => p.status === "pending_verification");
      if (pending) {
        setExistingProof(pending);
        setError("ငွေလွှဲအထောက်အထား တင်ထားပြီး စစ်ဆေးဆဲ ဖြစ်ပါသည်။");
        return;
      }
      // Persisted idempotency key -> deterministic proof path on retry.
      const storageKey = `pyinsara-payment-proof:${auth.user.id}:${order.id}`;
      if (!idemKeyRef.current) {
        idemKeyRef.current = localStorage.getItem(storageKey) || crypto.randomUUID();
        localStorage.setItem(storageKey, idemKeyRef.current);
      }
      const extension = file.name.split(".").pop()?.toLowerCase() || "jpg";
      const filePath = `${auth.user.id}/${order.id}/${idemKeyRef.current}.${extension}`;
      const { error: uploadError } = await supabase.storage
        .from("payment-proofs")
        .upload(filePath, file, { contentType: file.type, upsert: true });
      if (uploadError) throw uploadError;
      const row = {
        order_id: order.id, method,
        transaction_reference: reference.trim(),
        proof_image_url: filePath, status: "pending_verification",
      };
      let { error: insertError } = await supabase
        .from("payment_proofs").insert({ ...row, idempotency_key: idemKeyRef.current });
      if (insertError && isMissingColumn(insertError)) {
        const retry = await supabase.from("payment_proofs").insert(row);
        insertError = retry.error;
      }
      if (insertError && insertError.code !== "23505") {
        await supabase.storage.from("payment-proofs").remove([filePath]);
        throw insertError;
      }
      localStorage.removeItem(storageKey);
      router.push(`/orders/${order.id}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "ငွေလွှဲအထောက်အထား တင်ရာတွင် အမှားဖြစ်နေပါသည်။");
    } finally {
      submitGuard.current = false;
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto min-h-screen max-w-2xl px-4 py-8">
      <h1 className="mb-6 text-2xl font-bold text-red-700">ငွေပေးချေမှု အထောက်အထားတင်ရန်</h1>
      {!order ? (
        error ? <p className="text-center text-red-600">{error}</p>
        : <OwlLoader className="!min-h-[180px]" />
      ) : (
        <div className="space-y-5">
          <section className="rounded-xl border bg-white p-5">
            <p className="text-sm text-gray-500">အော်ဒါနံပါတ်</p>
            <p className="font-bold">{order.order_number}</p>
            <p className="mt-3 text-sm text-gray-500">စုစုပေါင်း</p>
            <p className="font-bold">{money(order.total_mmk)}</p>
            {walletPaid > 0 && <p className="mt-1 text-sm text-gray-600">Wallet မှ ပေးပြီး -{money(walletPaid)}</p>}
            {pointsPaid > 0 && <p className="mt-1 text-sm text-gray-600">Point လျှော့ငွေ -{money(pointsPaid)}</p>}
            <p className="mt-3 text-sm text-gray-500">လွှဲရမည့်ကျန်ငွေ</p>
            <p className="text-2xl font-bold text-red-700">{money(due)}</p>
          </section>

          {settings && (settings.transfer_account_number || settings.transfer_qr_url) && !blocked && !existingProof && (
            <section className="space-y-1 rounded-xl border bg-white p-5 text-sm">
              <h2 className="font-bold text-red-700">ငွေလွှဲရမည့်အကောင့်</h2>
              {settings.transfer_account_name && <p>{settings.transfer_account_name}</p>}
              {settings.transfer_account_holder && <p>{settings.transfer_account_holder}</p>}
              {settings.transfer_account_number && <p className="break-all font-bold">{settings.transfer_account_number}</p>}
              {settings.transfer_qr_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={settings.transfer_qr_url} alt="ငွေလွှဲ QR" className="mx-auto max-h-64 object-contain" />
              )}
              {settings.transfer_instructions && <p>{settings.transfer_instructions}</p>}
            </section>
          )}

          {blocked ? (
            <p className="rounded-lg bg-amber-50 p-4 text-sm font-semibold text-amber-800">{blocked}</p>
          ) : existingProof ? (
            <section className="rounded-xl border border-amber-300 bg-amber-50 p-5 text-sm">
              <h2 className="font-bold text-amber-900">ငွေလွှဲအထောက်အထား တင်ထားပြီးပါပြီ</h2>
              <p className="mt-2">စစ်ဆေးဆဲ ဖြစ်ပါသည်။ ထပ်တင်ရန် မလိုပါ။</p>
              {existingProof.method && <p className="mt-1">နည်းလမ်း: {existingProof.method}</p>}
              {existingProof.transaction_reference && (
                <p className="mt-1 break-all">Transaction: {existingProof.transaction_reference}</p>
              )}
            </section>
          ) : (
            <>
              <section className="space-y-4 rounded-xl border bg-white p-5">
                <label className="block">
                  ငွေလွှဲနည်း
                  <select className="mt-1 w-full rounded-lg border p-3" value={method}
                    onChange={(e) => setMethod(e.target.value)}>
                    <option value="KBZPay">KBZPay</option>
                    <option value="WavePay">WavePay</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Other">အခြားနည်းလမ်း</option>
                  </select>
                </label>
                <label className="block">
                  Transaction နံပါတ်
                  <input className="mt-1 w-full rounded-lg border p-3" value={reference}
                    onChange={(e) => setReference(e.target.value)} placeholder="ငွေလွှဲနံပါတ် ဖြည့်ပါ" />
                </label>
                <label className="block">
                  ငွေလွှဲ Screenshot
                  <input type="file" accept="image/jpeg,image/png,image/webp"
                    className="mt-2 block w-full rounded-lg border p-3"
                    onChange={(e) => setFile(e.target.files?.[0] || null)} />
                  <span className="mt-1 block text-xs text-gray-500">JPG, PNG, WEBP ဖိုင်၊ 5MB အများဆုံး</span>
                </label>
                {file && (
                  <div className="mt-3 rounded-xl border border-[#E5D8C8] bg-white p-3">
                    <img src={URL.createObjectURL(file)} alt="ငွေလွှဲပြေစာ Preview" className="mx-auto max-h-72 w-auto rounded-lg object-contain" />
                    <p className="mt-2 text-center text-xs text-green-700">{file.name}</p>
                  </div>
                )}
              </section>
              {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
              <button onClick={submitProof} disabled={loading}
                className="w-full rounded-lg bg-red-700 px-5 py-4 font-bold text-white disabled:opacity-50">
                {loading ? "တင်နေပါသည်..." : "ငွေလွှဲအထောက်အထား တင်မည်"}
              </button>
            </>
          )}
        </div>
      )}
    </main>
  );
}
