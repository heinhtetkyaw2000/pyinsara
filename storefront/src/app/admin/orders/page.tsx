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
  subtotal_mmk: number;
  delivery_fee_mmk: number;
  total_mmk: number;
  created_at: string;
  proof_url?: string;
  proof_id?: string;
  proof_status?: string;
};

type Item = {
  id: string;
  product_name_my: string;
  variant_label: string | null;
  quantity: number;
  unit_price_mmk: number;
  line_total_mmk: number;
};

type Proof = {
  proof_image_url: string;
  status: string;
};

const money = (n: number) =>
  `${Number(n || 0).toLocaleString("en-US")} ကျပ်`;

const labels: Record<string, string> = {
  pending: "အမှာစာအသစ်",
  confirmed: "အတည်ပြုပြီး",
  packing: "ပစ္စည်းထုပ်ပိုးနေပါပြီ",
  shipped: "ပို့ဆောင်နေပါပြီ",
  delivered: "လက်ခံရရှိပါပြီ",
  cancelled: "ပယ်ဖျက်ပြီးပါပြီ",
};

const paymentLabels: Record<string, string> = {
  unpaid: "ငွေမချေရသေးပါ",
  pending_verification: "ငွေလွှဲစစ်ဆေးရန်",
  paid: "ငွေလက်ခံပြီး",
  failed: "ငွေပေးချေမှု မအောင်မြင်ပါ",
  refunded: "ငွေပြန်အမ်းပြီး",
  refund_pending: "ငွေပြန်အမ်းရန် ကျန်ရှိ",
};

export default function AdminOrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const busyRef = useRef(false);
  const [selected, setSelected] = useState<Order | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [proofUrl, setProofUrl] = useState("");
  const [zoom, setZoom] = useState(false);
  const [message, setMessage] = useState("");
  const [filter, setFilter] = useState("all");

  const loadOrders = useCallback(async () => {
    setLoading(true);

    const { data, error } = await supabase
      .from("orders")
      .select(
        "id,order_number,customer_name,phone,delivery_address,township,city,note,status,payment_status,payment_method,subtotal_mmk,delivery_fee_mmk,total_mmk,created_at"
      )
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) {
      setMessage(error.message);
      setLoading(false);
      return;
    }

    const rows = (data || []) as Order[];
    const ids = rows.map((o) => o.id);

    if (ids.length) {
      let proofsRes = await supabase
        .from("payment_proofs")
        .select("id,order_id,proof_image_url,status,created_at")
        .in("order_id", ids)
        .order("created_at", { ascending: false });
      if (proofsRes.error) {
        proofsRes = await supabase
          .from("payment_proofs")
          .select("id,order_id,proof_image_url,status")
          .in("order_id", ids) as typeof proofsRes;
      }

      // Latest proof per order wins (rows are newest-first when possible).
      const proofMap = new Map<string, { url?: string; id: string; status: string }>();
      for (const proof of proofsRes.data || []) {
        if (proofMap.has(proof.order_id)) continue;
        let url: string | undefined;
        if (proof.proof_image_url) {
          const { data: signed } = await supabase.storage
            .from("payment-proofs")
            .createSignedUrl(proof.proof_image_url, 3600);
          url = signed?.signedUrl;
        }
        proofMap.set(proof.order_id, { url, id: proof.id, status: proof.status });
      }

      setOrders(
        rows.map((o) => ({
          ...o,
          proof_url: proofMap.get(o.id)?.url,
          proof_id: proofMap.get(o.id)?.id,
          proof_status: proofMap.get(o.id)?.status,
        }))
      );
    } else {
      setOrders(rows);
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    void loadOrders();

    const channel = supabase
      .channel("pyinsara-admin-orders")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "orders" },
        () => void loadOrders()
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [loadOrders]);

  async function details(order: Order) {
    setSelected(order);
    setItems([]);
    setProofUrl("");

    const [{ data: orderItems, error }, proofRes] =
      await Promise.all([
        supabase
          .from("order_items")
          .select(
            "id,product_name_my,variant_label,quantity,unit_price_mmk,line_total_mmk"
          )
          .eq("order_id", order.id),

        supabase
          .from("payment_proofs")
          .select("id,proof_image_url,status,created_at")
          .eq("order_id", order.id)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

    if (error) {
      setMessage(error.message);
    } else {
      setItems((orderItems || []) as Item[]);
    }

    let proof = proofRes.data;
    if (proofRes.error) {
      const retry = await supabase
        .from("payment_proofs")
        .select("id,proof_image_url,status")
        .eq("order_id", order.id)
        .limit(1)
        .maybeSingle();
      proof = retry.data as typeof proof;
    }

    if (proof?.proof_image_url) {
      const { data } = await supabase.storage
        .from("payment-proofs")
        .createSignedUrl(proof.proof_image_url, 3600);

      if (data?.signedUrl) {
        setProofUrl(data.signedUrl);
      }
    }
  }

  async function changeStatus(order: Order, value: string) {
    if (busyRef.current) return;
    if (value === "shipped" && order.status !== "packing") {
      setMessage("ပစ္စည်းထုပ်ပိုးပြီးမှ ပို့ဆောင်မှုအဆင့် ပြောင်းနိုင်ပါသည်။");
      return;
    }
    if (value === "delivered" && order.status !== "shipped") {
      setMessage("ပို့ဆောင်ပြီးမှ လက်ခံရရှိအဆင့် ပြောင်းနိုင်ပါသည်။");
      return;
    }
    busyRef.current = true;
    setBusy(order.id);
    setMessage("");
    try {
      const patch: Record<string, unknown> = {
        status: value,
        updated_at: new Date().toISOString(),
      };
      if (value === "shipped") patch.shipped_at = new Date().toISOString();
      const { data, error } = await supabase
        .from("orders").update(patch)
        .eq("id", order.id).eq("status", order.status)
        .select("id").maybeSingle();
      if (error) {
        setMessage(error.message);
      } else if (!data) {
        setMessage("အမှာစာအခြေအနေ ပြောင်းသွားပြီးဖြစ်သည်။ ပြန်လည်ရယူပြီး စစ်ပါ။");
        await loadOrders();
      } else {
        setMessage("အမှာစာအခြေအနေ ပြောင်းလဲပြီးပါပြီ။");
        await loadOrders();
        if (selected?.id === order.id) setSelected({ ...order, status: value });
      }
    } finally {
      busyRef.current = false;
      setBusy("");
    }
  }

  async function confirmPayment(order: Order) {
    if (busyRef.current) return;
    const isCod = order.payment_method === "cod";
    if (!isCod && order.payment_status !== "paid" && !order.proof_url) {
      setMessage("ငွေလွှဲပြေစာပုံ မတွေ့ပါ။ ပြေစာကို အရင်စစ်ဆေးပါ။");
      return;
    }
    if (!confirm(
      isCod
        ? `${order.order_number} ကို အတည်ပြုမှာ သေချာပါသလား။ ငွေကို ပစ္စည်းရောက်မှ ကောက်ခံရပါမည်။`
        : `${order.order_number} အတွက် ငွေလက်ခံရရှိကြောင်း အတည်ပြုမှာ သေချာပါသလား။`
    )) return;

    busyRef.current = true;
    setBusy(order.id);
    setMessage("");
    try {
      // COD: confirm the order only; payment stays unpaid until collected.
      const patch: Record<string, unknown> = {
        status: "confirmed",
        updated_at: new Date().toISOString(),
      };
      if (!isCod) patch.payment_status = "paid";
      const { data, error } = await supabase
        .from("orders").update(patch)
        .eq("id", order.id).eq("status", "pending")
        .select("id").maybeSingle();
      if (error) { setMessage(error.message); return; }
      if (!data) {
        setMessage("အမှာစာအခြေအနေ ပြောင်းသွားပြီးဖြစ်သည်။ ပြန်လည်ရယူပြီး စစ်ပါ။");
        await loadOrders();
        return;
      }
      if (!isCod) {
        // Verify the specific latest proof only.
        let proofId = order.proof_id;
        if (!proofId) {
          const { data: latest } = await supabase
            .from("payment_proofs").select("id")
            .eq("order_id", order.id)
            .order("created_at", { ascending: false }).limit(1).maybeSingle();
          proofId = latest?.id;
        }
        if (proofId) {
          const { error: proofError } = await supabase
            .from("payment_proofs").update({ status: "verified" }).eq("id", proofId);
          setMessage(proofError
            ? "ငွေလက်ခံပြီးပါပြီ။ ပြေစာအခြေအနေ ပြောင်းရာတွင် အမှားရှိသည်: " + proofError.message
            : "ငွေလက်ခံပြီး အမှာစာ Confirm ဖြစ်ပါပြီ။");
        } else {
          setMessage("ငွေလက်ခံပြီး အမှာစာ Confirm ဖြစ်ပါပြီ။");
        }
      } else {
        setMessage("အမှာစာ အတည်ပြုပြီးပါပြီ။ ငွေကို ပစ္စည်းရောက်မှ ကောက်ခံပါ။");
      }
      await loadOrders();
    } finally {
      busyRef.current = false;
      setBusy("");
    }
  }

  async function collectPayment(order: Order) {
    if (busyRef.current) return;
    if (!confirm(`${order.order_number} အတွက် ငွေ ${money(order.total_mmk)} ကောက်ခံပြီးကြောင်း မှတ်မှာ သေချာပါသလား။`)) return;
    busyRef.current = true;
    setBusy(order.id);
    setMessage("");
    try {
      const { data, error } = await supabase
        .from("orders")
        .update({ payment_status: "paid", updated_at: new Date().toISOString() })
        .eq("id", order.id)
        .eq("status", order.status)
        .eq("payment_status", order.payment_status)
        .select("id").maybeSingle();
      if (error) setMessage(error.message);
      else if (!data) {
        setMessage("အမှာစာအခြေအနေ ပြောင်းသွားပြီးဖြစ်သည်။ ပြန်လည်ရယူပြီး စစ်ပါ။");
        await loadOrders();
      } else {
        setMessage("ငွေကောက်ခံပြီးကြောင်း မှတ်ပြီးပါပြီ။");
        await loadOrders();
      }
    } finally {
      busyRef.current = false;
      setBusy("");
    }
  }

  async function cancel(order: Order) {
    if (busyRef.current) return;
    const paid = order.payment_status === "paid";
    if (!confirm(
      paid
        ? `${order.order_number} ကို ပယ်ဖျက်မှာ သေချာပါသလား။ ငွေလက်ခံထားပြီးဖြစ်သဖြင့် ဝယ်သူထံ ငွေပြန်အမ်းရန် လိုအပ်ပါမည်။`
        : `${order.order_number} ကို ပယ်ဖျက်မှာ သေချာပါသလား။`
    )) return;
    busyRef.current = true;
    setBusy(order.id);
    setMessage("");
    try {
      const patch: Record<string, unknown> = {
        status: "cancelled",
        updated_at: new Date().toISOString(),
      };
      if (paid) patch.payment_status = "refund_pending";
      let { data, error } = await supabase
        .from("orders").update(patch)
        .eq("id", order.id).eq("status", order.status)
        .select("id").maybeSingle();
      let refundNote = paid ? " ငွေပြန်အမ်းရန် ကျန်ရှိနေပါသည်။" : "";
      if (error && paid && (error.code === "23514" || /check|payment_status/i.test(error.message))) {
        // refund_pending not allowed by constraint yet: cancel, keep paid.
        const retry = await supabase
          .from("orders")
          .update({ status: "cancelled", updated_at: new Date().toISOString() })
          .eq("id", order.id).eq("status", order.status)
          .select("id").maybeSingle();
        data = retry.data; error = retry.error;
        refundNote = " ငွေပြန်အမ်းမှု အခြေအနေ မှတ်၍ မရသေးပါ။ ဝယ်သူထံ ငွေပြန်အမ်းရန် ကိုယ်တိုင် မှတ်သားထားပါ။";
      }
      if (error) setMessage(error.message);
      else if (!data) {
        setMessage("အမှာစာအခြေအနေ ပြောင်းသွားပြီးဖြစ်သည်။ ပြန်လည်ရယူပြီး စစ်ပါ။");
        await loadOrders();
      } else {
        setMessage("အမှာစာ ပယ်ဖျက်ပြီးပါပြီ။" + refundNote);
        await loadOrders();
      }
    } finally {
      busyRef.current = false;
      setBusy("");
    }
  }

  const visible =
    filter === "all"
      ? orders
      : orders.filter((o) => o.status === filter);

  return (
    <main className="min-h-screen bg-[#f7f1e8] px-4 py-6 text-[#302326]">
      <div className="mx-auto max-w-5xl">
        <a
          href="/admin"
          className="text-sm font-semibold text-[#791e30]"
        >
          ← Admin Dashboard
        </a>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-[#791e30]">
              အမှာစာစီမံခန့်ခွဲမှု
            </h1>
            <p className="text-sm text-stone-600">
              နောက်ဆုံးအမှာစာ ၁၀၀ ခု
            </p>
          </div>

          <button
            onClick={() => void loadOrders()}
            className="rounded-xl border border-[#b99558] bg-white px-4 py-2"
          >
            ပြန်လည်ရယူရန်
          </button>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          {[
            "all",
            "pending",
            "confirmed",
            "packing",
            "shipped",
            "delivered",
            "cancelled",
          ].map((status) => (
            <button
              key={status}
              onClick={() => setFilter(status)}
              className={`rounded-full px-3 py-2 text-xs font-bold ${
                filter === status
                  ? "bg-[#791e30] text-white"
                  : "border bg-white"
              }`}
            >
              {status === "all"
                ? "အားလုံး"
                : labels[status] || status}
            </button>
          ))}
        </div>

        {message && (
          <p className="mt-3 rounded-xl bg-white p-3 text-sm">
            {message}
          </p>
        )}

        {loading ? (
          <OwlLoader className="!min-h-[150px]" />
        ) : visible.length === 0 ? (
          <p className="py-10 text-center">
            အမှာစာမရှိသေးပါ။
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {visible.map((order) => (
              <section
                key={order.id}
                className="rounded-2xl border border-[#e5d7c3] bg-white p-4 shadow-sm"
              >
                <div className="flex flex-wrap justify-between gap-2">
                  <div>
                    <p className="font-bold text-[#791e30]">
                      {order.order_number}
                    </p>

                    <p>
                      {order.customer_name} · {order.phone}
                    </p>

                    <p className="text-xs text-stone-500">
                      {new Date(order.created_at).toLocaleString(
                        "en-GB"
                      )}
                    </p>

                    {order.proof_url && (
                      <button
                        onClick={() => {
                          setProofUrl(order.proof_url || "");
                          setZoom(true);
                        }}
                        className="mt-2 flex items-center gap-2 text-xs font-bold text-[#791e30]"
                      >
                        <img
                          src={order.proof_url}
                          alt="ပြေစာ"
                          className="h-14 w-14 rounded-lg border object-cover"
                        />
                        ငွေလွှဲပြေစာ ကြည့်ရန်
                      </button>
                    )}
                  </div>

                  <div className="text-right">
                    <p className="font-bold">
                      {money(order.total_mmk)}
                    </p>
                    <p className="text-sm">
                      {labels[order.status] || order.status}
                    </p>
                    <p className="text-xs text-stone-500">
                      {paymentLabels[order.payment_status] ||
                        order.payment_status}
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  {order.status === "pending" && (
                    <button
                      disabled={
                        busy === order.id ||
                        (order.payment_method !== "cod" &&
                          order.payment_status !== "paid" &&
                          !order.proof_url)
                      }
                      onClick={() => void confirmPayment(order)}
                      className="rounded-xl bg-[#791e30] px-4 py-2 text-sm font-bold text-white disabled:opacity-40"
                    >
                      {order.payment_method === "cod"
                        ? "အမှာစာအတည်ပြုရန်"
                        : "မှန်ကန်ပါသည်"}
                    </button>
                  )}

                  {order.status === "confirmed" && (
                    <button
                      disabled={busy === order.id}
                      onClick={() =>
                        void changeStatus(order, "packing")
                      }
                      className="rounded-xl bg-[#b99558] px-4 py-2 text-sm font-bold text-white disabled:opacity-40"
                    >
                      ပစ္စည်းထုပ်ပိုးနေပါပြီ
                    </button>
                  )}

                  {order.status === "packing" && (
                    <button
                      disabled={busy === order.id}
                      onClick={() =>
                        void changeStatus(order, "shipped")
                      }
                      className="rounded-xl bg-[#791e30] px-4 py-2 text-sm font-bold text-white disabled:opacity-40"
                    >
                      ပို့ဆောင်နေပါပြီ
                    </button>
                  )}

                  {order.status === "shipped" && (
                    <button
                      disabled={busy === order.id}
                      onClick={() => void changeStatus(order, "delivered")}
                      className="rounded-xl bg-[#b99558] px-4 py-2 text-sm font-bold text-white disabled:opacity-40"
                    >
                      လက်ခံရရှိပါပြီ
                    </button>
                  )}

                  {order.payment_method === "cod" &&
                    ["confirmed", "delivered"].includes(order.status) &&
                    !["paid", "refunded", "refund_pending"].includes(order.payment_status) && (
                      <button
                        disabled={busy === order.id}
                        onClick={() => void collectPayment(order)}
                        className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-40"
                      >
                        ငွေကောက်ခံပြီး
                      </button>
                    )}

                  {["pending", "confirmed", "packing"].includes(
                    order.status
                  ) && (
                    <button
                      disabled={busy === order.id}
                      onClick={() => void cancel(order)}
                      className="rounded-xl border border-red-300 px-4 py-2 text-sm font-bold text-red-700 disabled:opacity-40"
                    >
                      ပယ်ဖျက်ခြင်း
                    </button>
                  )}

                  <button
                    onClick={() => void details(order)}
                    className="rounded-xl border border-[#b99558] px-4 py-2 text-sm font-semibold"
                  >
                    အသေးစိတ်
                  </button>
                </div>
              </section>
            ))}
          </div>
        )}

        {selected && (
          <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 p-4">
            <div className="mx-auto my-8 max-w-lg rounded-2xl bg-[#fffdf9] p-5">
              <div className="flex justify-between">
                <h2 className="font-bold text-[#791e30]">
                  အမှာစာအသေးစိတ်
                </h2>
                <button onClick={() => setSelected(null)}>
                  ✕
                </button>
              </div>

              <p className="mt-2 font-bold">
                {selected.order_number}
              </p>
              <p>
                {selected.customer_name} · {selected.phone}
              </p>
              <p className="text-sm">
                {selected.delivery_address} {selected.township}{" "}
                {selected.city}
              </p>
              {selected.note && (
                <p className="mt-2 text-sm">
                  မှတ်ချက် - {selected.note}
                </p>
              )}

              <h3 className="mt-4 font-bold">
                မှာယူထားသောပစ္စည်းများ
              </h3>

              {items.map((item) => (
                <div
                  key={item.id}
                  className="border-b py-2 text-sm"
                >
                  {item.product_name_my} · {item.variant_label} ×{" "}
                  {item.quantity}
                  <b className="float-right">
                    {money(item.line_total_mmk)}
                  </b>
                </div>
              ))}

              <p className="mt-3 font-bold">
                ပစ္စည်းဖိုး {money(selected.subtotal_mmk)}
              </p>
              <p className="text-sm">
                ပို့ခ {money(selected.delivery_fee_mmk)}
              </p>
              <p className="mt-1 font-bold">
                စုစုပေါင်း {money(selected.total_mmk)}
              </p>

              <h3 className="mt-4 font-bold">
                ငွေလွှဲပြေစာ
              </h3>

              {proofUrl ? (
                <button
                  onClick={() => setZoom(true)}
                  className="mt-2 block w-full"
                >
                  <img
                    src={proofUrl}
                    alt="ငွေလွှဲပြေစာ"
                    className="max-h-72 w-full rounded-xl border object-contain"
                  />
                  <span className="text-xs text-[#791e30]">
                    ပုံကိုနှိပ်၍ အကြီးကြည့်ရန်
                  </span>
                </button>
              ) : (
                <p className="mt-2 rounded-xl bg-stone-100 p-4 text-sm text-stone-500">
                  ငွေလွှဲပြေစာပုံ မရှိပါ။
                </p>
              )}
            </div>
          </div>
        )}

        {zoom && proofUrl && (
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/90 p-3"
            onClick={() => setZoom(false)}
          >
            <img
              src={proofUrl}
              alt="ပြေစာအကြီး"
              className="max-h-full max-w-full object-contain"
            />
          </div>
        )}
      </div>
    </main>
  );
}
