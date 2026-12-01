"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "../lib/supabase";

type Order = {
  id: string;
  order_number: string;
  customer_name: string;
  total_mmk: number;
  status: string;
  payment_status: string;
  created_at: string;
};

export default function Dashboard() {
  const router = useRouter();
  const [orders, setOrders] = useState<Order[]>([]);
  const [productCount, setProductCount] = useState(0);
  const [orderCount, setOrderCount] = useState(0);
  const [revenue, setRevenue] = useState(0);
  const [loading, setLoading] = useState(true);

  async function loadDashboard() {
    const [products, orderData] = await Promise.all([
      supabase.from("products").select("*", { count: "exact", head: true }),
      supabase.from("orders").select(
        "id,order_number,customer_name,total_mmk,status,payment_status,created_at"
      ).order("created_at", { ascending: false })
    ]);

    if (!products.error) setProductCount(products.count || 0);

    if (!orderData.error && orderData.data) {
      const rows = orderData.data as Order[];
      setOrders(rows.slice(0, 6));
      setOrderCount(rows.length);
      setRevenue(rows.reduce((sum, item) =>
        item.payment_status === "paid"
          ? sum + Number(item.total_mmk || 0) : sum, 0
      ));
    }
    setLoading(false);
  }

  useEffect(() => {
    loadDashboard();
  }, []);

  async function logout() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  const money = (value: number) =>
    new Intl.NumberFormat("en-US").format(value) + " Ks";

  const statusText: Record<string, string> = {
    pending: "စောင့်ဆိုင်း",
    confirmed: "အတည်ပြုပြီး",
    packing: "ထုပ်ပိုးနေ",
    shipped: "ပို့ဆောင်နေ",
    delivered: "ပို့ပြီး",
    cancelled: "ပယ်ဖျက်",
  };

  return (
    <div className="admin-shell">
      <aside className="sidebar">
        <div className="brand">
          <img src="/pyinsara-logo.jpg" alt="Pyinsara" />
          <div><b>PYINSARA</b><small>ADMIN PANEL</small></div>
        </div>

        <div className="nav-label">MAIN MENU</div>
        <nav>
          <Link className="nav-active" href="/">▦　Dashboard</Link>
          <Link href="/products">▣　ကုန်ပစ္စည်းများ</Link>
          <Link href="/orders">▤　အမှာစာများ</Link>
          <Link href="/payments">▧　ငွေပေးချေမှု</Link>
          <Link href="/profit">◈　အမြတ် / အရှုံး</Link>
        </nav>

        <div className="sidebar-bottom">
          <span>Pyinsara Shopping</span>
          <button onClick={logout}>↪　Logout</button>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div>
            <small>PYINSARA / OVERVIEW</small>
            <h1>Dashboard</h1>
            <p>မင်္ဂလာပါ။ သင့်ဆိုင်၏ လုပ်ငန်းအခြေအနေကို ကြည့်ရှုနိုင်ပါပြီ။</p>
          </div>
          <div className="admin-badge">●　Admin</div>
        </header>

        <section className="welcome-banner">
          <div>
            <span>WELCOME TO PYINSARA</span>
            <h2>လုပ်ငန်းအခြေအနေ အကျဉ်းချုပ်</h2>
            <p>သင့်ဆိုင်၏ အော်ဒါနှင့် ရောင်းအားများကို စီမံခန့်ခွဲပါ။</p>
          </div>
          <img src="/pyinsara-logo.jpg" alt="Pyinsara Logo" />
        </section>

        <section className="stats-grid">
          <article className="stat-card">
            <div className="stat-icon">▣</div>
            <small>ကုန်ပစ္စည်း စုစုပေါင်း</small>
            <strong>{loading ? "..." : productCount}</strong>
            <span>Products</span>
          </article>
          <article className="stat-card">
            <div className="stat-icon">▤</div>
            <small>အော်ဒါ စုစုပေါင်း</small>
            <strong>{loading ? "..." : orderCount}</strong>
            <span>Orders</span>
          </article>
          <article className="stat-card">
            <div className="stat-icon">₭</div>
            <small>လက်ခံရရှိပြီး ဝင်ငွေ</small>
            <strong className="money">{loading ? "..." : money(revenue)}</strong>
            <span>Paid Orders</span>
          </article>
          <article className="stat-card">
            <div className="stat-icon">◷</div>
            <small>စောင့်ဆိုင်းနေသော အော်ဒါ</small>
            <strong>{loading ? "..." : orders.filter(o => o.status === "pending").length}</strong>
            <span>Pending Orders</span>
          </article>
        </section>

        <section className="section-heading">
          <div><h2>နောက်ဆုံး အော်ဒါများ</h2><p>Recent Orders</p></div>
          <Link href="/orders" className="view-all">အော်ဒါအားလုံး ကြည့်ရန် →</Link>
        </section>

        <div className="table-card">
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>အော်ဒါနံပါတ်</th>
                  <th>ဖောက်သည်</th>
                  <th>စုစုပေါင်း</th>
                  <th>အခြေအနေ</th>
                  <th>ငွေပေးချေမှု</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={5}>Loading...</td></tr>
                ) : orders.length === 0 ? (
                  <tr><td colSpan={5}>အော်ဒါ မရှိသေးပါ။</td></tr>
                ) : orders.map(order => (
                  <tr key={order.id}>
                    <td>{order.order_number}</td>
                    <td>{order.customer_name}</td>
                    <td>{money(Number(order.total_mmk))}</td>
                    <td><span className="status-pill">{statusText[order.status] || order.status}</span></td>
                    <td>{order.payment_status === "paid" ? "ပေးချေပြီး" : "မပေးချေရသေး"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <footer>© 2026 Pyinsara Shopping System</footer>
      </main>
    </div>
  );
}
