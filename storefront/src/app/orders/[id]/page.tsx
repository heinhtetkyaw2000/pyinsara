"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { QRCodeSVG } from "qrcode.react";
import OwlLoader from "@/components/owl-loader";
import { saveReceiptImage } from "@/lib/receipt-image";

type Order = {
  id: string;
  order_number: string;
  customer_name: string;
  phone: string;
  delivery_address: string;
  township: string;
  city: string;
  note: string | null;
  status: string;
  payment_status: string;
  shipped_at?: string | null;
  subtotal_mmk: number;
  delivery_fee_mmk: number;
  total_mmk: number;
  points_redeemed: number;
  points_discount_mmk: number;
  payment_method?: string | null;
  discount_mmk?: number | null;
  created_at: string;
};

type OrderItem = {
  id: string;
  product_name_my: string;
  variant_label: string | null;
  quantity: number;
  unit_price_mmk: number;
  line_total_mmk: number;
};

const statusLabels: Record<string, string> = {
  pending: "အမှာစာအသစ်",
  confirmed: "ငွေလက်ခံရရှိပါပြီ",
  packing: "ငွေလက်ခံရရှိပါပြီ",
  shipped: "ပို့ဆောင်နေပါပြီ",
  delivered: "လက်ခံရရှိပါပြီ",
  cancelled: "ပယ်ဖျက်ပြီးပါပြီ",
};

const paymentLabels: Record<string, string> = {
  unpaid: "ငွေမချေရသေးပါ",
  pending_verification: "ငွေပေးချေမှု စစ်ဆေးနေပါသည်",
  paid: "ငွေပေးချေပြီးပါပြီ",
  failed: "ငွေပေးချေမှု မအောင်မြင်ပါ",
  refunded: "ငွေပြန်အမ်းပြီးပါပြီ",
};

export default function OrderDetailPage() {
  const params = useParams();
  const router = useRouter();
  const orderId = String(params.id);

  const [order, setOrder] = useState<Order | null>(null);
  const [items, setItems] = useState<OrderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [actionMessage, setActionMessage] = useState("");
  const [savingImage, setSavingImage] = useState(false);
  const receiptQrRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    async function loadOrder() {
      const { data: sessionData } = await supabase.auth.getSession();
      const user = sessionData.session?.user;
      if (!user) { router.replace(`/login?next=/orders/${orderId}`); return; }

      const { data: orderData, error: orderError } = await supabase
        .from("orders")
        .select("*")
        .eq("id", orderId)
        .eq("user_id", user.id)
        .maybeSingle();

      if (orderError || !orderData) {
        setError("ဤအမှာစာကို ရှာမတွေ့ပါ။");
        setLoading(false);
        return;
      }

      const { data: itemData, error: itemError } = await supabase
        .from("order_items")
        .select("id, product_name_my, variant_label, quantity, unit_price_mmk, line_total_mmk")
        .eq("order_id", orderId);

      if (itemError) {
        setError(itemError.message);
      } else {
        setOrder(orderData as Order);
        setItems((itemData || []) as OrderItem[]);
      }

      setLoading(false);
    }

    loadOrder();
  }, [orderId, router]);

  useEffect(() => {
    if (order && window.location.hash === "#receipt") document.getElementById("receipt")?.scrollIntoView({ behavior: "smooth" });
  }, [order]);

  async function updateCustomerStatus(next: "cancelled" | "delivered") {
    if (!order || actionBusy) return;
    if (next === "cancelled" && order.status === "shipped") return;
    setActionBusy(true); setActionMessage("");
    const { error } = await supabase.rpc("pyinsara_customer_order_action", { p_order_id: order.id, p_action: next === "cancelled" ? "cancel" : "delivered" });
    if (error) setActionMessage("အခြေအနေပြောင်းလဲမရပါ။ " + error.message);
    else { setOrder({ ...order, status: next }); setActionMessage(next === "cancelled" ? "ပယ်ဖျက်ပြီးပါပြီ။" : "လက်ခံရရှိကြောင်း အတည်ပြုပြီးပါပြီ။"); }
    setActionBusy(false);
  }

  const money = (value: number) =>
    new Intl.NumberFormat("en-US").format(Number(value || 0)) + " ကျပ်";

  const paymentMethodLabels: Record<string, string> = {
    cod: "ပစ္စည်းရောက်မှ ငွေချေ",
    wallet: "ပိုက်ဆံအိတ်",
    receipt: "ငွေလွှဲ",
    bank_transfer: "ငွေလွှဲ",
    cash: "ငွေသား",
    split: "ခွဲချေ",
    credit: "အကြွေး",
  };

  async function shareReceipt() {
    if (!order) return;
    const lines = [
      "ပဉ္စရာ ဝယ်ယူမှုပြေစာ",
      `အမှာစာနံပါတ်: ${order.order_number}`,
      ...items.map((i) => `${i.product_name_my}${i.variant_label ? ` (${i.variant_label})` : ""} × ${i.quantity} = ${money(i.line_total_mmk)}`),
      `စုစုပေါင်း: ${money(order.total_mmk)}`,
      `https://pyinsara.vercel.app/orders/${order.id}`,
    ].join("\n");
    try {
      if (navigator.share) await navigator.share({ title: "ပဉ္စရာ ပြေစာ", text: lines });
      else { await navigator.clipboard.writeText(lines); setActionMessage("ပြေစာ ကော်ပီကူးပြီးပါပြီ။"); }
    } catch {}
  }

  async function saveReceiptAsImage() {
    if (!order || savingImage) return;
    setSavingImage(true);
    try {
      const summaryLines = [
        { label: "ပစ္စည်းတန်ဖိုး", value: money(order.subtotal_mmk) },
        ...(Number(order.discount_mmk) > 0 ? [{ label: "လျှော့ငွေ", value: `-${money(Number(order.discount_mmk))}` }] : []),
        ...(Number(order.points_discount_mmk) > 0 ? [{ label: "အမှတ်လျှော့ငွေ", value: `-${money(order.points_discount_mmk)}` }] : []),
        { label: "ပို့ဆောင်ခ", value: money(order.delivery_fee_mmk) },
        { label: "စုစုပေါင်း", value: money(order.total_mmk), bold: true },
        { label: "ငွေချေနည်း", value: order.payment_method ? paymentMethodLabels[order.payment_method] || order.payment_method : "-" },
        { label: "ငွေပေးချေမှု", value: paymentLabels[order.payment_status] || order.payment_status },
      ];
      const result = await saveReceiptImage({
        title: "ပဉ္စရာ",
        subtitle: "ဝယ်ယူမှုပြေစာ",
        metaLines: [
          `အမှာစာနံပါတ်: ${order.order_number}`,
          `ရက်စွဲ: ${new Date(order.created_at).toLocaleString("en-GB")}`,
          `ဝယ်သူ: ${order.customer_name} · ${order.phone}`,
        ],
        items: items.map((item) => ({
          name: `${item.product_name_my}${item.variant_label ? ` (${item.variant_label})` : ""}`,
          detail: `${money(item.unit_price_mmk)} × ${item.quantity}`,
          amount: money(item.line_total_mmk),
        })),
        summaryLines,
        qrSvg: receiptQrRef.current?.querySelector("svg"),
        qrCaption: "QR ဖတ်ပြီး အမှာစာ ကြည့်နိုင်သည်",
        fileName: `pyinsara-receipt-${order.order_number}`,
      });
      setActionMessage(result === "shared" ? "ပြေစာပုံ မျှဝေရန် ဖွင့်ပြီးပါပြီ။" : "ပြေစာပုံ သိမ်းပြီးပါပြီ။");
    } catch {
      setActionMessage("ပြေစာပုံ သိမ်းမရပါ။ ထပ်ကြိုးစားပါ။");
    } finally {
      setSavingImage(false);
    }
  }

  if (loading) {
    return (
      <OwlLoader className="min-h-screen bg-[#fffdf9]" />
    );
  }

  if (error || !order) {
    return (
      <main className="min-h-screen bg-[#fffdf9] px-4 py-12">
        <div className="mx-auto max-w-3xl rounded-2xl border border-red-200 bg-white p-6 shadow-sm">
          <p className="rounded-xl bg-red-50 p-4 text-red-700">
            {error || "အမှာစာမရှိပါ။"}
          </p>
          <Link href="/orders" className="mt-5 inline-block font-semibold text-[#991b25]">
            ← အမှာစာစာရင်းသို့ ပြန်သွားရန်
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#fffdf9] px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-3xl">
        <div className="mb-6 rounded-3xl bg-gradient-to-r from-[#74121b] to-[#a5222d] p-6 text-white shadow-lg sm:p-8">
          <p className="text-sm font-semibold tracking-wide text-[#f5d98e]">
            PYINSARA · ပဉ္စရာ
          </p>
          <h1 className="mt-2 text-2xl font-bold sm:text-3xl">
            အမှာစာအသေးစိတ်
          </h1>
          <p className="mt-2 text-sm text-red-100">
            သင်မှာယူထားသော ပစ္စည်းနှင့် ငွေပေးချေမှု အချက်အလက်များ
          </p>
          <div className="mt-5 h-1 w-16 rounded-full bg-[#d6a83e]" />
        </div>

        <section className="mb-5 rounded-2xl border border-[#eee2c9] bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap justify-between gap-4">
            <div>
              <p className="text-xs text-stone-400">အမှာစာနံပါတ်</p>
              <h2 className="mt-1 text-xl font-bold text-[#991b25]">
                {order.order_number}
              </h2>
              <p className="mt-2 text-xs text-stone-500">
                {new Date(order.created_at).toLocaleString("en-GB")}
              </p>
            </div>
            <div className="rounded-xl bg-[#fff4dc] px-4 py-3 text-center">
              <p className="text-xs text-[#8a641d]">စုစုပေါင်းကျသင့်ငွေ</p>
              <p className="mt-1 text-lg font-bold text-[#74121b]">
                {money(order.total_mmk)}
              </p>
            </div>
          </div>

          <div className="mt-5 grid gap-3 border-t border-[#f1e8d7] pt-5 sm:grid-cols-2">
            <div className="rounded-xl bg-[#fffaf0] p-4">
              <p className="text-xs text-stone-400">အမှာစာအခြေအနေ</p>
              <p className="mt-2 font-bold text-[#8a641d]">
                {order.status === "pending" && order.payment_status === "paid" ? "ငွေလက်ခံရရှိပါပြီ" : statusLabels[order.status] || order.status}
              </p>
            </div>
            <div className="rounded-xl bg-[#fffaf0] p-4">
              <p className="text-xs text-stone-400">ငွေပေးချေမှု</p>
              <p className="mt-2 font-bold text-[#991b25]">
                {paymentLabels[order.payment_status] || order.payment_status}
              </p>
            </div>
          </div>
        </section>

        <section className="mb-5 rounded-2xl border border-[#eee2c9] bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-5 flex items-center justify-between">
            <h2 className="text-lg font-bold text-[#74121b]">
              မှာယူထားသော ပစ္စည်းများ
            </h2>
            <span className="rounded-full bg-[#fff1d2] px-3 py-1 text-xs font-bold text-[#8a641d]">
              {items.length} မျိုး
            </span>
          </div>

          {items.length === 0 ? (
            <p className="py-5 text-center text-sm text-stone-500">
              ပစ္စည်းစာရင်း မရှိသေးပါ။
            </p>
          ) : (
            <div className="space-y-4">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="flex justify-between gap-3 border-b border-[#f1e8d7] pb-4 last:border-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-stone-800">
                      {item.product_name_my}
                    </p>
                    <p className="mt-1 text-sm text-stone-500">
                      {item.variant_label || "ပစ္စည်း"} × {item.quantity}
                    </p>
                    <p className="mt-1 text-xs text-stone-400">
                      တစ်ခု - {money(item.unit_price_mmk)}
                    </p>
                  </div>
                  <strong className="whitespace-nowrap text-[#74121b]">
                    {money(item.line_total_mmk)}
                  </strong>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="mb-5 rounded-2xl border border-[#eee2c9] bg-white p-5 shadow-sm sm:p-6">
          <h2 className="mb-5 text-lg font-bold text-[#74121b]">
            ပို့ဆောင်ရန် အချက်အလက်
          </h2>
          <div className="space-y-3 text-sm">
            <div>
              <p className="text-xs text-stone-400">လက်ခံသူအမည်</p>
              <p className="mt-1 font-semibold">{order.customer_name}</p>
            </div>
            <div>
              <p className="text-xs text-stone-400">ဖုန်းနံပါတ်</p>
              <p className="mt-1 font-semibold">{order.phone}</p>
            </div>
            <div>
              <p className="text-xs text-stone-400">ပို့ဆောင်မည့်လိပ်စာ</p>
              <p className="mt-1 font-semibold leading-6">
                {order.delivery_address}, {order.township}, {order.city}
              </p>
            </div>
            {order.note && (
              <div className="rounded-xl bg-[#fffaf0] p-3">
                <p className="text-xs text-stone-400">မှတ်ချက်</p>
                <p className="mt-1">{order.note}</p>
              </div>
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-[#eee2c9] bg-white p-5 shadow-sm sm:p-6">
          <h2 className="mb-5 text-lg font-bold text-[#74121b]">
            ငွေစာရင်း
          </h2>

          <div className="space-y-3 text-sm">
            <div className="flex justify-between gap-3">
              <span className="text-stone-600">ပစ္စည်းတန်ဖိုး</span>
              <span className="font-semibold">{money(order.subtotal_mmk)}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-stone-600">ပို့ဆောင်ခ</span>
              <span className="font-semibold">{money(order.delivery_fee_mmk)}</span>
            </div>
            {Number(order.points_discount_mmk) > 0 && (
              <div className="flex justify-between gap-3 text-green-700">
                <span>Point လျှော့ငွေ ({order.points_redeemed} Point)</span>
                <span className="font-semibold">-{money(order.points_discount_mmk)}</span>
              </div>
            )}
          </div>

          <div className="my-5 border-t border-dashed border-[#dfcfad]" />
          <div className="flex justify-between gap-3 text-lg font-bold">
            <span className="text-stone-800">စုစုပေါင်း</span>
            <span className="text-[#991b25]">{money(order.total_mmk)}</span>
          </div>

          {order.payment_status !== "paid" &&
            order.status !== "cancelled" &&
            order.payment_method !== "cod" &&
            order.payment_status !== "refunded" &&
            order.payment_status !== "refund_pending" && (
              <Link
                href={`/orders/${order.id}/payment`}
                className="mt-6 block rounded-xl bg-gradient-to-r from-[#991b25] to-[#74121b] px-4 py-3.5 text-center font-bold text-white shadow-sm transition hover:brightness-110"
              >
                ငွေပေးချေမှု အထောက်အထားတင်ရန် →
              </Link>
            )}
        </section>

        <section id="receipt" className="receipt-print mt-5 rounded-2xl border border-dashed border-[#c9a86a] bg-white p-5 shadow-sm">
          <div className="text-center">
            <p className="text-lg font-bold text-[#74121b]">ပဉ္စရာ</p>
            <p className="text-sm font-semibold">ဝယ်ယူမှုပြေစာ</p>
            <p className="mt-1 text-xs text-stone-500">{order.order_number} · {new Date(order.created_at).toLocaleString("en-GB")}</p>
            <p className="text-xs text-stone-500">{order.customer_name} · {order.phone}</p>
          </div>
          <div className="my-3 border-t border-dashed border-[#dfcfad]" />
          <div className="space-y-2 text-sm">
            {items.map((item) => (
              <div key={item.id} className="flex justify-between gap-3">
                <span className="min-w-0">{item.product_name_my}{item.variant_label ? ` (${item.variant_label})` : ""}<span className="block text-xs text-stone-500">{money(item.unit_price_mmk)} × {item.quantity}</span></span>
                <span className="whitespace-nowrap font-semibold">{money(item.line_total_mmk)}</span>
              </div>
            ))}
          </div>
          <div className="my-3 border-t border-dashed border-[#dfcfad]" />
          <div className="space-y-1 text-sm">
            <div className="flex justify-between"><span>ပစ္စည်းတန်ဖိုး</span><span>{money(order.subtotal_mmk)}</span></div>
            {Number(order.discount_mmk) > 0 && <div className="flex justify-between text-green-700"><span>လျှော့ငွေ</span><span>-{money(Number(order.discount_mmk))}</span></div>}
            {Number(order.points_discount_mmk) > 0 && <div className="flex justify-between text-green-700"><span>အမှတ်လျှော့ငွေ</span><span>-{money(order.points_discount_mmk)}</span></div>}
            <div className="flex justify-between"><span>ပို့ဆောင်ခ</span><span>{money(order.delivery_fee_mmk)}</span></div>
            <div className="flex justify-between text-base font-bold"><span>စုစုပေါင်း</span><span className="text-[#991b25]">{money(order.total_mmk)}</span></div>
            <div className="flex justify-between text-xs text-stone-600"><span>ငွေချေနည်း</span><span>{order.payment_method ? paymentMethodLabels[order.payment_method] || order.payment_method : "-"}</span></div>
            <div className="flex justify-between text-xs text-stone-600"><span>ငွေပေးချေမှု</span><span>{paymentLabels[order.payment_status] || order.payment_status}</span></div>
          </div>
          <div ref={receiptQrRef} className="mt-4 flex flex-col items-center gap-1">
            <QRCodeSVG value={`https://pyinsara.vercel.app/orders/${order.id}`} size={132} level="M" />
            <p className="text-[11px] text-stone-500">QR ဖတ်ပြီး အမှာစာ ကြည့်နိုင်သည်</p>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2 print:hidden">
            <button onClick={() => window.print()} className="rounded-xl bg-[#791e30] px-2 py-2.5 text-sm font-bold text-white">ပုံနှိပ်ရန်</button>
            <button disabled={savingImage} onClick={() => void saveReceiptAsImage()} className="rounded-xl bg-[#b99558] px-2 py-2.5 text-sm font-bold text-white disabled:opacity-50">{savingImage ? "သိမ်းနေသည်…" : "ပုံအဖြစ် သိမ်းရန်"}</button>
            <button onClick={() => void shareReceipt()} className="rounded-xl border border-[#791e30] px-2 py-2.5 text-sm font-bold text-[#791e30]">မျှဝေရန်</button>
          </div>
          <style>{`@media print { body * { visibility: hidden; } .receipt-print, .receipt-print * { visibility: visible; } .receipt-print { position: absolute; inset: 0 auto auto 0; width: 100%; box-shadow: none; } }`}</style>
        </section>

        {actionMessage && <p className="mt-5 rounded-xl bg-[#fff4dc] p-3 text-sm text-[#791e30]">{actionMessage}</p>}
        {order.status !== "cancelled" && order.status !== "delivered" && (
          <section className="mt-5 space-y-3 rounded-2xl border border-[#eee2c9] bg-white p-5">
            {order.status !== "shipped" && <button disabled={actionBusy} onClick={() => { if (confirm("ဤအမှာစာကို ပယ်ဖျက်မှာ သေချာပါသလား။")) void updateCustomerStatus("cancelled"); }} className="w-full rounded-xl border border-red-300 px-4 py-3 font-bold text-red-700 disabled:opacity-50">ပယ်ဖျက်ခြင်း</button>}
            {order.status === "shipped" && <button disabled={actionBusy} onClick={() => { if (confirm("ပစ္စည်းလက်ခံရရှိပြီးပြီလား။")) void updateCustomerStatus("delivered"); }} className="w-full rounded-xl bg-[#791e30] px-4 py-3 font-bold text-white disabled:opacity-50">လက်ခံရရှိပါပြီ</button>}
            {order.status === "shipped" && <p className="text-center text-xs text-stone-500">၄၈ နာရီအတွင်း အတည်မပြုပါက အလိုအလျောက် လက်ခံရရှိပါပြီ ဖြစ်ပါမည်။</p>}
          </section>
        )}

        <Link
          href="/orders"
          className="mt-7 block text-center text-sm font-semibold text-[#991b25]"
        >
          ← အမှာစာစာရင်းသို့ ပြန်သွားရန်
        </Link>
      </div>
    </main>
  );
}
