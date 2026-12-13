"use client";

import OwlLoader from "@/components/owl-loader";
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";

type Order = {
  id: string;
  order_number: string;
  customer_name: string;
  phone: string;
  delivery_address: string;
  township: string | null;
  city: string | null;
  note: string | null;
  status: string;
  payment_status: string;
  payment_method: string;
  tracking_number: string | null;
  subtotal_mmk: number;
  delivery_fee_mmk: number;
  total_mmk: number;
  created_at: string;
};

type Item = {
  id: string;
  product_name_my: string;
  variant_label: string | null;
  quantity: number;
  unit_price_mmk: number;
  line_total_mmk: number;
};

const statuses = [
  "pending",
  "confirmed",
  "packing",
  "shipped",
  "delivered",
  "cancelled",
];

const paymentStatuses = [
  "unpaid",
  "pending_verification",
  "paid",
  "failed",
  "refunded",
];

const money = (n: number) => `${Number(n || 0).toLocaleString("en-US")} ကျပ်`;

export default function AdminOrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [selected, setSelected] = useState<Order | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [message, setMessage] = useState("");
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const announcedOrderIds = useRef(new Set<string>());

  const loadOrders = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("orders")
      .select(
        "id,order_number,customer_name,phone,delivery_address,township,city,note,status,payment_status,payment_method,tracking_number,subtotal_mmk,delivery_fee_mmk,total_mmk,created_at"
      )
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) setMessage(error.message);
    else setOrders((data || []) as Order[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    const refreshFromRealtime = () => { void loadOrders(); };
    window.addEventListener("pyinsara:data-changed", refreshFromRealtime);
    return () => window.removeEventListener("pyinsara:data-changed", refreshFromRealtime);
  }, [loadOrders]);

  const speakOrder = useCallback((orderNumber: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const announcement = new SpeechSynthesisUtterance(
      `အသိပေးချက်။ အမှာစာနံပါတ် ${orderNumber} ရောက်ရှိလာပါပြီ။`
    );
    announcement.lang = "my-MM";
    const burmeseVoice = window.speechSynthesis
      .getVoices()
      .find((voice) => voice.lang.toLowerCase().startsWith("my"));
    if (burmeseVoice) announcement.voice = burmeseVoice;
    announcement.rate = 0.9;
    announcement.pitch = 1;
    window.speechSynthesis.speak(announcement);
  }, []);

  useEffect(() => {
    void loadOrders();

    const channel = supabase
      .channel("admin-new-order-announcements")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "orders" },
        (payload) => {
          const newOrder = payload.new as Partial<Order>;
          if (!newOrder.id || announcedOrderIds.current.has(newOrder.id)) return;
          announcedOrderIds.current.add(newOrder.id);
          void loadOrders();
          if (voiceEnabled) {
            speakOrder(newOrder.order_number || newOrder.id.slice(0, 8));
          }
          setMessage(
            `အမှာစာအသစ် ${newOrder.order_number || newOrder.id.slice(0, 8)} ရောက်ရှိလာပါပြီ။`
          );
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [loadOrders, speakOrder, voiceEnabled]);

  function enableOrderVoice() {
    if (!("speechSynthesis" in window)) {
      setMessage("ဤ Browser တွင် အသံဖတ်ပြစနစ် မရရှိနိုင်ပါ။");
      return;
    }
    setVoiceEnabled(true);
    window.speechSynthesis.cancel();
    const test = new SpeechSynthesisUtterance("အော်ဒါအသံအသိပေးချက် ဖွင့်ပြီးပါပြီ။");
    test.lang = "my-MM";
    const burmeseVoice = window.speechSynthesis
      .getVoices()
      .find((voice) => voice.lang.toLowerCase().startsWith("my"));
    if (burmeseVoice) test.voice = burmeseVoice;
    test.rate = 0.9;
    window.speechSynthesis.speak(test);
  }

  async function updateOrder(
    order: Order,
    field: "status" | "payment_status",
    value: string
  ) {
    setBusy(order.id);
    setMessage("");

    const { error } = await supabase
      .from("orders")
      .update({ [field]: value, updated_at: new Date().toISOString() })
      .eq("id", order.id);

    if (error) {
      setMessage(error.message);
    } else {
      setOrders((old) =>
        old.map((o) => (o.id === order.id ? { ...o, [field]: value } : o))
      );
      if (selected?.id === order.id) {
        setSelected({ ...selected, [field]: value });
      }
      setMessage("အော်ဒါအခြေအနေ ပြင်ဆင်ပြီးပါပြီ။");
    }
    setBusy("");
  }

  async function openDetails(order: Order) {
    setSelected(order);
    setItems([]);
    const { data, error } = await supabase
      .from("order_items")
      .select(
        "id,product_name_my,variant_label,quantity,unit_price_mmk,line_total_mmk"
      )
      .eq("order_id", order.id);

    if (error) setMessage(error.message);
    else setItems((data || []) as Item[]);
  }

  const visibleOrders =
    filter === "all" ? orders : orders.filter((o) => o.status === filter);

  return (
    <main className="min-h-screen bg-[#f7f1e8] px-4 py-6 text-[#302326]">
      <div className="mx-auto max-w-5xl">
        <a href="/admin" className="text-sm font-semibold text-[#791e30]">
          ← Admin Dashboard
        </a>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-[#791e30]">အော်ဒါစီမံခန့်ခွဲမှု</h1>
            <p className="mt-1 text-sm text-stone-600">နောက်ဆုံးအော်ဒါ ၁၀၀ ခု</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={voiceEnabled ? () => {
                setVoiceEnabled(false);
                window.speechSynthesis?.cancel();
              } : enableOrderVoice}
              className={`rounded-xl px-4 py-2 text-sm font-semibold ${voiceEnabled ? "bg-emerald-700 text-white" : "border border-[#b99558] bg-white"}`}
              aria-pressed={voiceEnabled}
            >
              {voiceEnabled ? "🔊 Order အသံဖွင့်ထားသည်" : "🔇 Order အသံဖွင့်ရန်"}
            </button>
            <button
              onClick={() => void loadOrders()}
              className="rounded-xl border border-[#b99558] px-4 py-2 text-sm font-semibold"
            >
              ပြန်လည်ရယူရန်
            </button>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          {["all", ...statuses].map((s) => (
            <button
              key={s}
              onClick={() => setFilter(s)}
              className={`rounded-full px-3 py-2 text-xs font-semibold ${
                filter === s
                  ? "bg-[#791e30] text-white"
                  : "border border-[#d8c7ad] bg-white"
              }`}
            >
              {s === "all" ? "အားလုံး" : s}
            </button>
          ))}
        </div>

        {message && (
          <p className="mt-4 rounded-xl bg-white p-3 text-sm">{message}</p>
        )}

        {loading ? (
          <OwlLoader className="!min-h-[150px]" />
        ) : visibleOrders.length === 0 ? (
          <p className="py-10 text-center text-stone-500">အော်ဒါမရှိသေးပါ။</p>
        ) : (
          <div className="mt-4 space-y-3">
            {visibleOrders.map((order) => (
              <section
                key={order.id}
                className="rounded-2xl border border-[#e5d7c3] bg-white p-4 shadow-sm"
              >
                <div className="flex flex-wrap justify-between gap-2">
                  <div>
                    <p className="font-bold text-[#791e30]">
                      {order.order_number || order.id.slice(0, 8)}
                    </p>
                    <p className="mt-1 text-sm">{order.customer_name}</p>
                    <p className="text-sm text-stone-500">{order.phone}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold">{money(order.total_mmk)}</p>
                    <p className="mt-1 text-xs text-stone-500">
                      {new Date(order.created_at).toLocaleString("en-GB")}
                    </p>
                  </div>
                </div>

                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-semibold text-stone-600">
                    Order Status
                    <select
                      value={order.status}
                      disabled={busy === order.id}
                      onChange={(e) =>
                        updateOrder(order, "status", e.target.value)
                      }
                      className="mt-1 w-full rounded-xl border border-[#d8c7ad] bg-[#fffdf9] p-3 text-sm text-[#302326]"
                    >
                      {statuses.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </label>

                  <label className="text-xs font-semibold text-stone-600">
                    Payment Status
                    <select
                      value={order.payment_status}
                      disabled={busy === order.id}
                      onChange={(e) =>
                        updateOrder(order, "payment_status", e.target.value)
                      }
                      className="mt-1 w-full rounded-xl border border-[#d8c7ad] bg-[#fffdf9] p-3 text-sm text-[#302326]"
                    >
                      {paymentStatuses.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                      {!paymentStatuses.includes(order.payment_status) && (
                        <option value={order.payment_status}>{order.payment_status}</option>
                      )}
                    </select>
                  </label>
                </div>

                <button
                  onClick={() => openDetails(order)}
                  className="mt-3 rounded-xl bg-[#791e30] px-4 py-2 text-sm font-semibold text-white"
                >
                  အော်ဒါအသေးစိတ်ကြည့်ရန်
                </button>
              </section>
            ))}
          </div>
        )}

        {selected && (
          <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 p-4">
            <div className="mx-auto my-8 max-w-lg rounded-2xl bg-[#fffdf9] p-5 shadow-xl">
              <div className="flex justify-between gap-3">
                <h2 className="text-lg font-bold text-[#791e30]">
                  အော်ဒါအသေးစိတ်
                </h2>
                <button
                  onClick={() => setSelected(null)}
                  className="text-xl"
                  aria-label="ပိတ်ရန်"
                >
                  ✕
                </button>
              </div>

              <p className="mt-3 font-semibold">
                {selected.order_number || selected.id}
              </p>
              <p className="mt-2 text-sm">{selected.customer_name}</p>
              <p className="text-sm">{selected.phone}</p>
              <p className="mt-1 text-sm">
                {selected.delivery_address} {selected.township || ""} {selected.city || ""}
              </p>
              <p className="mt-1 text-sm text-stone-500">
                မှတ်ချက် - {selected.note || "မရှိ"}
              </p>

              <h3 className="mt-5 font-bold">မှာယူထားသောပစ္စည်းများ</h3>
              {items.length === 0 ? (
                <p className="py-4 text-sm text-stone-500">
                  ပစ္စည်းမရှိပါ သို့မဟုတ် ရယူနေဆဲဖြစ်သည်။
                </p>
              ) : (
                <div className="mt-2 space-y-2">
                  {items.map((item) => (
                    <div key={item.id} className="border-b border-[#eadfce] py-2">
                      <p className="font-semibold">{item.product_name_my}</p>
                      <p className="text-xs text-stone-500">
                        {item.variant_label || ""} · {item.quantity} × {money(item.unit_price_mmk)}
                      </p>
                      <p className="text-right text-sm font-semibold">
                        {money(item.line_total_mmk)}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              <div className="mt-4 space-y-2 border-t border-[#d8c7ad] pt-3 text-sm">
                <p className="flex justify-between">
                  <span>ပစ္စည်းဖိုး</span><b>{money(selected.subtotal_mmk)}</b>
                </p>
                <p className="flex justify-between">
                  <span>ပို့ဆောင်ခ</span><b>{money(selected.delivery_fee_mmk)}</b>
                </p>
                <p className="flex justify-between text-base text-[#791e30]">
                  <b>စုစုပေါင်း</b><b>{money(selected.total_mmk)}</b>
                </p>
                <p>ငွေပေးချေမှုနည်းလမ်း - {selected.payment_method}</p>
                <p>Tracking Number - {selected.tracking_number || "မရှိသေးပါ"}</p>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
