"use client";

import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";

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
  subtotal_mmk: number;
  delivery_fee_mmk: number;
  total_mmk: number;
  payment_method: string;
  payment_status: string;
  tracking_number: string | null;
  created_at: string;
};

const orderStatuses = ["pending", "confirmed", "packing", "shipped", "delivered", "cancelled"];
const paymentStatuses = ["unpaid", "pending_verification", "paid", "failed", "refunded", "pending"];

const orderLabels: Record<string, string> = {
  pending: "စောင့်ဆိုင်းဆဲ",
  confirmed: "အတည်ပြုပြီး",
  packing: "ထုပ်ပိုးနေသည်",
  shipped: "ပို့ဆောင်နေသည်",
  delivered: "ပို့ဆောင်ပြီး",
  cancelled: "ပယ်ဖျက်ပြီး",
};

const paymentLabels: Record<string, string> = {
  unpaid: "ငွေမပေးရသေး",
  pending_verification: "ငွေစစ်ဆေးရန်",
  paid: "ငွေပေးချေပြီး",
  failed: "ငွေပေးချေမှု မအောင်မြင်",
  refunded: "ငွေပြန်အမ်းပြီး",
  pending: "စောင့်ဆိုင်းဆဲ",
};

export default function OrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");

  async function loadOrders() {
    setLoading(true);
    setMessage("");

    const { data, error } = await supabase
      .from("orders")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      setMessage("အော်ဒါဖတ်မရပါ။ " + error.message);
    } else {
      setOrders((data || []) as Order[]);
    }
    setLoading(false);
  }

  async function updateOrder(id: string, field: "status" | "payment_status", value: string) {
    setMessage("ပြင်ဆင်နေသည်...");

    const { error } = await supabase
      .from("orders")
      .update({ [field]: value, updated_at: new Date().toISOString() })
      .eq("id", id);

    if (error) {
      setMessage("ပြင်ဆင်မရပါ။ " + error.message);
      return;
    }

    setOrders((previous) =>
      previous.map((order) => order.id === id ? { ...order, [field]: value } : order)
    );
    setMessage("အော်ဒါအချက်အလက် ပြင်ဆင်ပြီးပါပြီ။");
  }

  useEffect(() => {
    loadOrders();
  }, []);

  const money = (value: number) => Number(value || 0).toLocaleString("en-US") + " ကျပ်";

  const filteredOrders = orders.filter((order) => {
    const keyword = search.toLowerCase();
    const matchesSearch =
      (order.order_number || "").toLowerCase().includes(keyword) ||
      (order.customer_name || "").toLowerCase().includes(keyword) ||
      (order.phone || "").includes(keyword);

    const matchesFilter =
      filter === "all" ||
      (filter === "unpaid" && order.payment_status !== "paid") ||
      (filter === "paid" && order.payment_status === "paid") ||
      order.status === filter;

    return matchesSearch && matchesFilter;
  });

  const paidCount = orders.filter((o) => o.payment_status === "paid").length;
  const pendingCount = orders.filter((o) => o.status === "pending").length;
  const totalRevenue = orders
    .filter((o) => o.payment_status === "paid")
    .reduce((sum, o) => sum + Number(o.total_mmk || 0), 0);

  const selectStyle = {
    width: "100%",
    padding: "11px 12px",
    border: "1px solid #eadcc8",
    borderRadius: 9,
    background: "#fff",
    color: "#542b2b",
    marginTop: 7,
    outlineColor: "#d6a83e",
  } as const;

  const cardStyle = {
    background: "#fff",
    border: "1px solid #eee3d5",
    borderRadius: 15,
    padding: 19,
    boxShadow: "0 5px 18px #6b28200a",
  } as const;

  return (
    <main style={{ minHeight: "100vh", padding: "26px 4%", background: "#fffaf5", color: "#332525" }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 15, marginBottom: 27 }}>
        <div>
          <small style={{ color: "#b58a35", letterSpacing: 2, fontWeight: 800 }}>PYINSARA / ORDER CENTER</small>
          <h1 style={{ color: "#8f101c", fontSize: 29, margin: "8px 0", fontWeight: 850 }}>အော်ဒါစီမံခန့်ခွဲမှု</h1>
          <p style={{ color: "#927e7b", margin: 0, fontSize: 13 }}>အော်ဒါနှင့် ငွေပေးချေမှု အခြေအနေများကို စီမံပါ</p>
        </div>
        <button onClick={loadOrders} style={{ border: 0, borderRadius: 10, padding: "12px 18px", color: "#fff", background: "#8f101c", fontWeight: 800, boxShadow: "0 5px 12px #8f101c25" }}>
          ↻ ပြန်လည်ဖတ်ရန်
        </button>
      </header>

      <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 14, marginBottom: 22 }}>
        {[
          { label: "အော်ဒါစုစုပေါင်း", value: orders.length.toLocaleString(), icon: "📦" },
          { label: "စောင့်ဆိုင်းဆဲ", value: pendingCount.toLocaleString(), icon: "⏳" },
          { label: "ငွေပေးချေပြီး", value: paidCount.toLocaleString(), icon: "✓" },
          { label: "ရရှိငွေ", value: money(totalRevenue), icon: "💰" },
        ].map((item, index) => (
          <article key={item.label} style={{ ...cardStyle, borderTop: `4px solid ${index === 3 ? "#d6a83e" : "#8f101c"}` }}>
            <div style={{ fontSize: 25 }}>{item.icon}</div>
            <p style={{ color: "#927e7b", fontSize: 12, margin: "11px 0 6px" }}>{item.label}</p>
            <strong style={{ color: "#8f101c", fontSize: 20 }}>{item.value}</strong>
          </article>
        ))}
      </section>

      {message && (
        <div style={{ background: "#fff4dc", color: "#805b19", border: "1px solid #f0dfb5", borderRadius: 10, padding: 13, marginBottom: 16, overflowWrap: "anywhere" }}>
          {message}
        </div>
      )}

      <section style={{ ...cardStyle, marginBottom: 19 }}>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="အော်ဒါနံပါတ်၊ ဖောက်သည်အမည်၊ ဖုန်းနံပါတ် ရှာရန်"
            style={{ flex: "1 1 240px", minWidth: 0, padding: 12, border: "1px solid #eadcc8", borderRadius: 9 }}
          />
          <select value={filter} onChange={(e) => setFilter(e.target.value)} style={{ ...selectStyle, width: "auto", minWidth: 180, marginTop: 0 }}>
            <option value="all">အော်ဒါအားလုံး</option>
            <option value="pending">စောင့်ဆိုင်းဆဲ</option>
            <option value="confirmed">အတည်ပြုပြီး</option>
            <option value="packing">ထုပ်ပိုးနေသည်</option>
            <option value="shipped">ပို့ဆောင်နေသည်</option>
            <option value="delivered">ပို့ဆောင်ပြီး</option>
            <option value="cancelled">ပယ်ဖျက်ပြီး</option>
            <option value="unpaid">ငွေမပေးရသေး</option>
            <option value="paid">ငွေပေးချေပြီး</option>
          </select>
        </div>
      </section>

      <section style={{ ...cardStyle, padding: 0, overflow: "hidden" }}>
        <div style={{ padding: "18px 20px", borderBottom: "1px solid #eee3dc", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
          <strong style={{ color: "#8f101c", fontSize: 17 }}>အော်ဒါစာရင်း</strong>
          <span style={{ color: "#927e7b", fontSize: 12 }}>ပြသထားသောအော်ဒါ {filteredOrders.length} ခု</span>
        </div>

        {loading ? (
          <p style={{ padding: 25, color: "#927e7b" }}>အော်ဒါများ ဖတ်နေသည်...</p>
        ) : filteredOrders.length === 0 ? (
          <p style={{ padding: 25, color: "#927e7b" }}>အော်ဒါမရှိသေးပါ။</p>
        ) : (
          <div>
            {filteredOrders.map((order) => (
              <article key={order.id} style={{ padding: "20px", borderBottom: "1px solid #f0e8e3" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 15 }}>
                  <div style={{ minWidth: 190, flex: "1 1 240px" }}>
                    <span style={{ display: "inline-block", color: "#8f101c", background: "#fff0ed", padding: "6px 10px", borderRadius: 7, fontSize: 13, fontWeight: 800 }}>
                      #{order.order_number}
                    </span>
                    <p style={{ margin: "11px 0 4px", fontWeight: 800, color: "#382d2b", fontSize: 16 }}>{order.customer_name}</p>
                    <p style={{ margin: 0, color: "#897977", fontSize: 13 }}>{order.phone}</p>
                    <p style={{ margin: "8px 0", color: "#897977", fontSize: 13, lineHeight: 1.7 }}>
                      {order.delivery_address} {order.township || ""} {order.city || ""}
                    </p>
                    <small style={{ color: "#a18f8b" }}>{new Date(order.created_at).toLocaleString("my-MM")}</small>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <small style={{ color: "#a18f8b" }}>အော်ဒါတန်ဖိုး</small>
                    <div style={{ color: "#8f101c", fontSize: 21, fontWeight: 900, marginTop: 5 }}>{money(order.total_mmk)}</div>
                    <span style={{ display: "inline-block", marginTop: 7, background: "#fff8e8", color: "#9b7429", padding: "5px 9px", borderRadius: 20, fontSize: 11 }}>
                      {order.payment_method || "—"}
                    </span>
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 13, marginTop: 18, padding: 14, background: "#fffaf5", borderRadius: 11 }}>
                  <label style={{ color: "#76615e", fontSize: 12, fontWeight: 700 }}>
                    အော်ဒါအခြေအနေ
                    <select value={order.status} onChange={(e) => updateOrder(order.id, "status", e.target.value)} style={selectStyle}>
                      {orderStatuses.map((status) => <option key={status} value={status}>{orderLabels[status] || status}</option>)}
                    </select>
                  </label>

                  <label style={{ color: "#76615e", fontSize: 12, fontWeight: 700 }}>
                    ငွေပေးချေမှုအခြေအနေ
                    <select value={order.payment_status} onChange={(e) => updateOrder(order.id, "payment_status", e.target.value)} style={selectStyle}>
                      {paymentStatuses.map((status) => <option key={status} value={status}>{paymentLabels[status] || status}</option>)}
                    </select>
                  </label>
                </div>

                {order.note && (
                  <p style={{ color: "#897977", background: "#fffaf5", padding: 11, borderRadius: 8, fontSize: 13, marginTop: 12 }}>
                    မှတ်ချက် - {order.note}
                  </p>
                )}
                {order.tracking_number && (
                  <p style={{ color: "#897977", fontSize: 13 }}>Tracking: {order.tracking_number}</p>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      <footer style={{ textAlign: "center", color: "#a99593", fontSize: 11, padding: 25 }}>
        © 2026 Pyinsara Shopping System
      </footer>
    </main>
  );
}
