"use client";

import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";

type Proof = {
  id: string;
  order_id: string;
  method: string;
  transaction_reference: string | null;
  proof_image_url: string | null;
  status: string;
  submitted_at: string;
  order?: {
    order_number: string;
    customer_name: string;
    phone: string;
    total_mmk: number;
    payment_method: string;
  } | null;
};

const labels: Record<string, string> = {
  unpaid: "ငွေမပေးရသေး",
  pending_verification: "စစ်ဆေးရန်",
  paid: "အတည်ပြုပြီး",
  failed: "ငြင်းပယ်ပြီး",
  refunded: "ငွေပြန်အမ်းပြီး",
  pending: "စောင့်ဆိုင်းဆဲ",
};

export default function PaymentsPage() {
  const [proofs, setProofs] = useState<Proof[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState<string | null>(null);

  async function loadProofs() {
    setLoading(true);
    setMessage("");

    const { data, error } = await supabase
      .from("payment_proofs")
      .select(`
        id,
        order_id,
        method,
        transaction_reference,
        proof_image_url,
        status,
        submitted_at,
        order:orders (
          order_number,
          customer_name,
          phone,
          total_mmk,
          payment_method
        )
      `)
      .order("submitted_at", { ascending: false });

    if (error) {
      setMessage("ငွေလွှဲအထောက်အထား ဖတ်မရပါ။ " + error.message);
      setProofs([]);
    } else {
      setProofs((data || []) as unknown as Proof[]);
    }

    setLoading(false);
  }

  async function updateProof(proof: Proof, status: "paid" | "failed") {
    const confirmText = status === "paid"
      ? "ဒီငွေပေးချေမှုကို အတည်ပြုမှာ သေချာပါသလား။"
      : "ဒီငွေလွှဲအထောက်အထားကို ငြင်းပယ်မှာ သေချာပါသလား။";

    if (!window.confirm(confirmText)) return;

    setSaving(proof.id);
    setMessage("ပြင်ဆင်နေသည်...");

    const { error: proofError } = await supabase
      .from("payment_proofs")
      .update({ status })
      .eq("id", proof.id);

    if (proofError) {
      setMessage("အထောက်အထားအခြေအနေ ပြင်မရပါ။ " + proofError.message);
      setSaving(null);
      return;
    }

    const { error: orderError } = await supabase
      .from("orders")
      .update({
        payment_status: status,
        updated_at: new Date().toISOString(),
      })
      .eq("id", proof.order_id);

    if (orderError) {
      setMessage("အထောက်အထားပြင်ပြီးပါပြီ၊ အော်ဒါအခြေအနေပြင်မရပါ။ " + orderError.message);
      await loadProofs();
      setSaving(null);
      return;
    }

    setMessage(status === "paid"
      ? "ငွေပေးချေမှု အတည်ပြုပြီးပါပြီ။"
      : "ငွေလွှဲအထောက်အထားကို ငြင်းပယ်ပြီးပါပြီ။");

    await loadProofs();
    setSaving(null);
  }

  useEffect(() => {
    loadProofs();
  }, []);

  const money = (value: number) =>
    Number(value || 0).toLocaleString("en-US") + " ကျပ်";

  const filtered = proofs.filter((proof) => {
    const order = proof.order;
    const matchesFilter = filter === "all" || proof.status === filter;
    const keyword = search.toLowerCase();
    const matchesSearch =
      (order?.order_number || "").toLowerCase().includes(keyword) ||
      (order?.customer_name || "").toLowerCase().includes(keyword) ||
      (order?.phone || "").includes(keyword) ||
      (proof.transaction_reference || "").toLowerCase().includes(keyword);

    return matchesFilter && matchesSearch;
  });

  const pendingCount = proofs.filter((p) => p.status === "pending_verification").length;
  const paidCount = proofs.filter((p) => p.status === "paid").length;
  const rejectedCount = proofs.filter((p) => p.status === "failed").length;

  const selectStyle = {
    padding: 11,
    border: "1px solid #eadcc8",
    borderRadius: 9,
    background: "#fff",
    color: "#542b2b",
  } as const;

  const cardStyle = {
    background: "#fff",
    border: "1px solid #eee3d5",
    borderRadius: 14,
    padding: 18,
    boxShadow: "0 5px 18px #6b28200a",
  } as const;

  return (
    <main style={{ minHeight: "100vh", padding: "26px 4%", background: "#fffaf5", color: "#332525" }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 15, marginBottom: 25 }}>
        <div>
          <small style={{ color: "#b58a35", letterSpacing: 2, fontWeight: 800 }}>PYINSARA / PAYMENTS</small>
          <h1 style={{ color: "#8f101c", fontSize: 28, margin: "8px 0" }}>ငွေပေးချေမှု စီမံခန့်ခွဲမှု</h1>
          <p style={{ color: "#927e7b", margin: 0, fontSize: 13 }}>ငွေလွှဲအထောက်အထားများ စစ်ဆေးအတည်ပြုရန်</p>
        </div>
        <button onClick={loadProofs} style={{ border: 0, borderRadius: 9, padding: "12px 17px", color: "#fff", background: "#8f101c", fontWeight: 800 }}>
          ↻ ပြန်ဖတ်ရန်
        </button>
      </header>

      <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(155px,1fr))", gap: 13, marginBottom: 20 }}>
        {[
          { label: "အထောက်အထားစုစုပေါင်း", value: proofs.length, icon: "📄" },
          { label: "စစ်ဆေးရန်", value: pendingCount, icon: "⏳" },
          { label: "အတည်ပြုပြီး", value: paidCount, icon: "✓" },
          { label: "ငြင်းပယ်ပြီး", value: rejectedCount, icon: "✕" },
        ].map((item, index) => (
          <article key={item.label} style={{ ...cardStyle, borderTop: `4px solid ${index === 2 ? "#b58a35" : "#8f101c"}` }}>
            <div style={{ fontSize: 24 }}>{item.icon}</div>
            <p style={{ color: "#927e7b", fontSize: 12, margin: "9px 0 5px" }}>{item.label}</p>
            <strong style={{ color: "#8f101c", fontSize: 23 }}>{item.value.toLocaleString()}</strong>
          </article>
        ))}
      </section>

      {message && (
        <div style={{ background: "#fff4dc", color: "#805b19", border: "1px solid #f0dfb5", borderRadius: 9, padding: 12, marginBottom: 15, overflowWrap: "anywhere" }}>
          {message}
        </div>
      )}

      <section style={{ ...cardStyle, marginBottom: 18 }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="အော်ဒါနံပါတ်၊ ဖောက်သည်၊ ဖုန်း၊ Transaction ID ရှာရန်"
            style={{ flex: "1 1 230px", minWidth: 0, ...selectStyle }}
          />
          <select value={filter} onChange={(e) => setFilter(e.target.value)} style={{ ...selectStyle, minWidth: 170 }}>
            <option value="all">အားလုံး</option>
            <option value="pending_verification">စစ်ဆေးရန်</option>
            <option value="paid">အတည်ပြုပြီး</option>
            <option value="failed">ငြင်းပယ်ပြီး</option>
            <option value="unpaid">ငွေမပေးရသေး</option>
            <option value="refunded">ငွေပြန်အမ်းပြီး</option>
          </select>
        </div>
      </section>

      <section style={{ ...cardStyle, padding: 0, overflow: "hidden" }}>
        <div style={{ padding: 18, borderBottom: "1px solid #eee3dc", display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
          <strong style={{ color: "#8f101c", fontSize: 17 }}>ငွေလွှဲအထောက်အထားစာရင်း</strong>
          <span style={{ color: "#927e7b", fontSize: 12 }}>ပြသထားသော {filtered.length} ခု</span>
        </div>

        {loading ? (
          <p style={{ padding: 22, color: "#927e7b" }}>ဖတ်နေသည်...</p>
        ) : filtered.length === 0 ? (
          <p style={{ padding: 22, color: "#927e7b" }}>ငွေလွှဲအထောက်အထား မရှိသေးပါ။</p>
        ) : (
          filtered.map((proof) => (
            <article key={proof.id} style={{ padding: 19, borderBottom: "1px solid #f0e8e3" }}>
              <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 15 }}>
                <div style={{ flex: "1 1 230px" }}>
                  <strong style={{ color: "#8f101c", fontSize: 16 }}>
                    #{proof.order?.order_number || proof.order_id.slice(0, 8)}
                  </strong>
                  <p style={{ margin: "8px 0 4px", fontWeight: 800 }}>{proof.order?.customer_name || "ဖောက်သည်အမည် မရှိပါ"}</p>
                  <p style={{ margin: 0, color: "#897977", fontSize: 13 }}>{proof.order?.phone || "ဖုန်းမရှိပါ"}</p>
                  <p style={{ color: "#897977", fontSize: 13, margin: "8px 0" }}>
                    Payment Method: {proof.method || "—"}
                  </p>
                  <p style={{ color: "#897977", fontSize: 13, margin: "5px 0" }}>
                    Transaction: {proof.transaction_reference || "—"}
                  </p>
                  <small style={{ color: "#a18f8b" }}>
                    {proof.submitted_at ? new Date(proof.submitted_at).toLocaleString("my-MM") : ""}
                  </small>
                </div>

                <div style={{ textAlign: "right" }}>
                  <strong style={{ color: "#8f101c", fontSize: 20 }}>
                    {money(proof.order?.total_mmk || 0)}
                  </strong>
                  <p style={{ margin: "8px 0", color: "#9b7429", background: "#fff8e8", padding: "6px 10px", borderRadius: 20, fontSize: 12 }}>
                    {labels[proof.status] || proof.status}
                  </p>
                </div>
              </div>

              {proof.proof_image_url && (
                <div style={{ marginTop: 14 }}>
                  <a href={proof.proof_image_url} target="_blank" rel="noreferrer" style={{ color: "#8f101c", fontWeight: 800, fontSize: 13 }}>
                    <img
                      src={proof.proof_image_url}
                      alt="Payment proof"
                      style={{ display: "block", width: "100%", maxWidth: 260, maxHeight: 240, objectFit: "contain", objectPosition: "left", border: "1px solid #eee3dc", borderRadius: 10, marginBottom: 8, background: "#fff" }}
                    />
                    ပုံအပြည့်ကြည့်ရန် ↗
                  </a>
                </div>
              )}

              {proof.status === "pending_verification" && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 9, marginTop: 16 }}>
                  <button
                    disabled={saving === proof.id}
                    onClick={() => updateProof(proof, "paid")}
                    style={{ border: 0, borderRadius: 9, padding: "11px 16px", background: "#287344", color: "#fff", fontWeight: 800 }}
                  >
                    {saving === proof.id ? "လုပ်ဆောင်နေသည်..." : "✓ ငွေလက်ခံအတည်ပြုမည်"}
                  </button>
                  <button
                    disabled={saving === proof.id}
                    onClick={() => updateProof(proof, "failed")}
                    style={{ border: 0, borderRadius: 9, padding: "11px 16px", background: "#a52a35", color: "#fff", fontWeight: 800 }}
                  >
                    ✕ ငြင်းပယ်မည်
                  </button>
                </div>
              )}
            </article>
          ))
        )}
      </section>

      <footer style={{ textAlign: "center", color: "#a99593", fontSize: 11, padding: 25 }}>
        © 2026 Pyinsara Shopping System
      </footer>
    </main>
  );
}
