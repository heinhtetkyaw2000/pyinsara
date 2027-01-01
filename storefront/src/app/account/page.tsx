"use client";

import { useCallback, useEffect, useMemo, useState, useRef, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import OwlLoader from "@/components/owl-loader";
import { productImage } from "@/lib/product-image";

type CartItem = {
  product_id: string;
  product_name_my: string;
  variant_id: string;
  variant_label: string;
  quantity: number;
  unit_price_mmk: number;
  image_url?: string | null;
};
type OrderRow = {
  id: string; order_number?: string | null; status: string; payment_status: string;
  subtotal_mmk: number; delivery_fee_mmk: number; total_mmk: number; created_at: string;
  shipped_at?: string | null; customer_name?: string; phone?: string;
  delivery_address?: string; note?: string | null;
};
type OrderItem = {
  id: string; order_id: string; product_id?: string | null; variant_id?: string | null; product_name_my: string;
  variant_label?: string | null; quantity: number; unit_price_mmk: number;
  line_total_mmk: number; image_url?: string | null;
};
type Filter = "all" | "delivered" | "cancelled";
const money = (n: number) => `${Number(n || 0).toLocaleString("en-US")} ကျပ်`;
const label = (o: OrderRow) => o.status === "cancelled" ? "ပယ်ဖျက်ပြီးပါပြီ" : o.status === "delivered" ? "လက်ခံရရှိပါပြီ" : o.status === "shipped" ? "ပို့ဆောင်နေပါပြီ" : o.payment_status === "paid" ? "ငွေလက်ခံရရှိပါပြီ" : "အမှာစာအသစ်";

export default function AccountPage() {
  const router = useRouter();
  const [userId, setUserId] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [customerCode, setCustomerCode] = useState("");
  const [codeCopied, setCodeCopied] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [avatarPath, setAvatarPath] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState("");
  const [avatarUploading, setAvatarUploading] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [points, setPoints] = useState(0);
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [orderItems, setOrderItems] = useState<OrderItem[]>([]);
  const [productImages, setProductImages] = useState<Record<string, string>>({});
  const [cart, setCart] = useState<CartItem[]>([]);
  const [expanded, setExpanded] = useState<string>("");
  const [historyFilter, setHistoryFilter] = useState<Filter>("all");
  const [historySearch, setHistorySearch] = useState("");
  const [now, setNow] = useState(Date.now());
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [actionBusy, setActionBusy] = useState("");

  const loadOrders = useCallback(async (uid: string) => {
    const { data, error } = await supabase.from("orders").select("*").eq("user_id", uid).order("created_at", { ascending: false }).limit(100);
    if (error) { setMessage("အော်ဒါများ ဖတ်မရပါ။ " + error.message); return; }
    const rows = (data || []) as OrderRow[];
    setOrders(rows);
    if (!rows.length) { setOrderItems([]); return; }
    const ids = rows.map(o => o.id);
    const { data: itemRows, error: itemError } = await supabase.from("order_items").select("*").in("order_id", ids);
    if (itemError) { setMessage("ပစ္စည်းစာရင်း ဖတ်မရပါ။ " + itemError.message); return; }
    const its = (itemRows || []) as OrderItem[];
    setOrderItems(its);
    const productIds = Array.from(new Set(its.map(i => i.product_id).filter(Boolean))) as string[];
    if (productIds.length) {
      const { data: products } = await supabase.from("products").select("id,image_url").in("id", productIds);
      const images: Record<string, string> = {};
      (products || []).forEach((p: { id: string; image_url?: string | null }) => { if (p.image_url) images[p.id] = p.image_url; });
      setProductImages(images);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    async function load() {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) { router.replace("/login?next=/account"); return; }
      const user = auth.user;
      if (user.user_metadata?.must_change_password === true) {
        router.replace("/change-password");
        return;
      }
      setUserId(user.id); setAuthEmail(user.email || "");
      const [{ data: profile }, { data: pointsData }] = await Promise.all([
        supabase.from("profiles").select("full_name,phone,address,customer_code,avatar_path").eq("id", user.id).maybeSingle(),
        supabase.from("customer_points").select("balance").eq("user_id", user.id).maybeSingle(),
      ]);
      if (!alive) return;
      setName(profile?.full_name || ""); setPhone(profile?.phone || "");
      setAddress(profile?.address || ""); setCustomerCode(profile?.customer_code || "");
      setAvatarPath(profile?.avatar_path || "");
      if (profile?.avatar_path) {
        const { data: avatarData } = await supabase.storage
          .from("py-community-media")
          .createSignedUrl(profile.avatar_path, 3600);
        if (alive) setAvatarUrl(avatarData?.signedUrl || "");
      }
      setPoints(Number(pointsData?.balance || 0));
      try {
        const saved = localStorage.getItem("pyinsara-cart");
        const parsed = saved ? JSON.parse(saved) : [];
        const cartItems = Array.isArray(parsed) ? parsed as CartItem[] : [];
        if (cartItems.length) {
          const pids = Array.from(new Set(cartItems.map(i => i.product_id).filter(Boolean)));
          const { data: products } = await supabase.from("products").select("id,image_url").in("id", pids);
          const map: Record<string, string> = {};
          (products || []).forEach((p: {id:string;image_url?:string|null}) => { if (p.image_url) map[p.id] = p.image_url; });
          cartItems.forEach(i => { i.image_url = productImage(i.product_name_my, map[i.product_id] || i.image_url); });
        }
        setCart(cartItems);
      } catch { setCart([]); }
      await loadOrders(user.id);
      if (alive) setLoading(false);
    }
    void load();
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [router, loadOrders]);

  function saveCart(next: CartItem[]) {
    setCart(next);
    localStorage.setItem("pyinsara-cart", JSON.stringify(next));
  }
  function changeQuantity(index: number, delta: number) {
    const next = [...cart]; const qty = next[index].quantity + delta;
    if (qty <= 0) { saveCart(next.filter((_, i) => i !== index)); return; }
    next[index] = { ...next[index], quantity: qty }; saveCart(next);
  }
  function removeCartItem(index: number) { saveCart(cart.filter((_, i) => i !== index)); }
  async function copyCustomerCode() {
    try { await navigator.clipboard.writeText(customerCode); setCodeCopied(true); window.setTimeout(() => setCodeCopied(false), 1800); }
    catch { setMessage("Copy မရပါ။ Customer Code ကို ဖိထားပြီး ကူးယူပါ။"); }
  }
  async function saveProfile(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setSaving(true); setMessage("");
    const { error } = await supabase.from("profiles").upsert({ id: userId, full_name: name.trim(), phone, address: address.trim() });
    setMessage(error ? "အချက်အလက် သိမ်းမရပါ။ " + error.message : "ကိုယ်ရေးအချက်အလက် သိမ်းဆည်းပြီးပါပြီ။"); setSaving(false);
  }
  function chooseAvatar(file: File | null) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setMessage("ဓာတ်ပုံဖိုင်ကိုသာ ရွေးချယ်ပါ။");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setMessage("Profile ပုံသည် 10MB ထက် မကျော်ရပါ။");
      return;
    }
    if (avatarPreview) URL.revokeObjectURL(avatarPreview);
    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
    setMessage("");
  }

  async function uploadAvatar() {
    if (!avatarFile || !userId || avatarUploading) return;
    setAvatarUploading(true);
    setMessage("");
    const ext = avatarFile.name.split(".").pop()?.toLowerCase() || "jpg";
    const path = `profiles/${userId}/avatar-${crypto.randomUUID()}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from("py-community-media")
      .upload(path, avatarFile, { contentType: avatarFile.type, upsert: false });

    if (uploadError) {
      setMessage("Profile ပုံတင်မရပါ။ " + uploadError.message);
      setAvatarUploading(false);
      return;
    }

    const { error: updateError } = await supabase
      .from("profiles")
      .update({ avatar_path: path })
      .eq("id", userId);

    if (updateError) {
      setMessage("ပုံတင်ပြီးပါပြီ။ Profile သိမ်းမရပါ။ " + updateError.message);
      setAvatarUploading(false);
      return;
    }

    const { data } = await supabase.storage
      .from("py-community-media")
      .createSignedUrl(path, 3600);

    setAvatarPath(path);
    setAvatarUrl(data?.signedUrl || "");
    if (avatarPreview) URL.revokeObjectURL(avatarPreview);
    setAvatarPreview("");
    setAvatarFile(null);
    setMessage("Profile ပုံ ပြောင်းလဲပြီးပါပြီ။");
    setAvatarUploading(false);
  }

  async function changePassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setSaving(true); setMessage("");
    if (newPassword.length < 8) { setMessage("Password အသစ် အနည်းဆုံး ၈ လုံး ရှိရပါမယ်။"); setSaving(false); return; }
    if (newPassword !== confirmPassword) { setMessage("Password အသစ်နှစ်ခု မတူပါ။"); setSaving(false); return; }
    const { error: loginError } = await supabase.auth.signInWithPassword({ email: authEmail, password: currentPassword });
    if (loginError) { setMessage("လက်ရှိ Password မှားနေပါတယ်။"); setSaving(false); return; }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    setMessage(error ? "Password ပြောင်းမရပါ။ " + error.message : "Password အသစ် ပြောင်းပြီးပါပြီ။");
    if (!error) { setCurrentPassword(""); setNewPassword(""); setConfirmPassword(""); }
    setSaving(false);
  }
  async function orderAction(order: OrderRow, action: "cancel" | "delivered") {
    if (actionBusy) return;
    if (action === "cancel" && !["pending", "confirmed", "packing"].includes(order.status)) return;
    if (action === "delivered" && order.status !== "shipped") return;
    const question = action === "cancel" ? "ဒီအမှာစာကို ပယ်ဖျက်မှာ သေချာပါသလား။" : "ပစ္စည်းလက်ခံရရှိပြီးပြီလား။";
    if (!window.confirm(question)) return;
    setActionBusy(order.id); setMessage("");
    const { error } = await supabase.rpc("pyinsara_customer_order_action", { p_order_id: order.id, p_action: action });
    if (error) setMessage("အော်ဒါအခြေအနေ ပြောင်းမရပါ။ " + error.message);
    else { setMessage(action === "cancel" ? "အမှာစာ ပယ်ဖျက်ပြီးပါပြီ။" : "လက်ခံရရှိကြောင်း အတည်ပြုပြီးပါပြီ။"); await loadOrders(userId); }
    setActionBusy("");
  }
  async function logout() { if (!window.confirm("အကောင့်မှ ထွက်မှာ သေချာပါသလား။")) return; await supabase.auth.signOut(); router.replace("/login"); router.refresh(); }

  const currentOrders = useMemo(() => orders.filter(o => !["delivered", "cancelled"].includes(o.status)), [orders]);
  const historyOrders = useMemo(() => orders.filter(o => ["delivered", "cancelled"].includes(o.status)).filter(o => historyFilter === "all" || o.status === historyFilter).filter(o => {
    if (!historySearch.trim()) return true;
    const q = historySearch.toLowerCase();
    return `${o.order_number || o.id} ${o.customer_name || ""} ${o.status}`.toLowerCase().includes(q) || orderItems.some(i => i.order_id === o.id && i.product_name_my.toLowerCase().includes(q));
  }), [orders, historyFilter, historySearch, orderItems]);
  const historyGroups = useMemo(() => {
    const groups: { date: string; orders: OrderRow[] }[] = [];
    historyOrders.forEach(order => {
      const date = new Date(order.created_at).toLocaleDateString("en-GB");
      const last = groups[groups.length - 1];
      if (last?.date === date) last.orders.push(order);
      else groups.push({ date, orders: [order] });
    });
    return groups;
  }, [historyOrders]);
  const cartTotal = cart.reduce((sum, i) => sum + i.quantity * i.unit_price_mmk, 0);
  const itemForOrder = (id: string) => orderItems.filter(i => i.order_id === id);
  const remaining = (o: OrderRow) => Math.max(0, 48 * 60 * 60 * 1000 - (now - new Date(o.shipped_at || o.created_at).getTime()));
  const countdown = (ms: number) => `${Math.floor(ms / 3600000).toString().padStart(2,"0")}:${Math.floor(ms % 3600000 / 60000).toString().padStart(2,"0")}:${Math.floor(ms % 60000 / 1000).toString().padStart(2,"0")}`;

  if (loading) return <OwlLoader className="min-h-screen" />;
  return <main className="min-h-screen bg-[#fffdf9] px-3 py-6 pb-28 text-[#302326] sm:px-4">
    <div className="mx-auto max-w-3xl space-y-5">
      <header className="rounded-3xl bg-gradient-to-r from-[#541522] to-[#791e30] p-5 text-white shadow-md">
        <p className="text-xs font-bold tracking-widest text-[#e2c17d]">PYINSARA · ပဉ္စရာ</p>
        <h1 className="mt-2 text-2xl font-bold">ကျွန်ုပ်၏ အကောင့်</h1>
        <div className="mt-3 flex flex-wrap items-center gap-2"><span className="font-bold">Customer Code: {customerCode || "—"}</span><button type="button" onClick={copyCustomerCode} disabled={!customerCode} className="rounded-lg border border-white/50 bg-white/10 px-3 py-1.5 text-xs font-bold">{codeCopied ? "ကူးယူပြီး ✓" : "📋 Copy"}</button></div>
        <div className="mt-4 rounded-xl bg-white/10 p-3"><p className="text-xs text-[#f1d493]">လက်ကျန်ဒင်္ဂါး</p><p className="text-2xl font-bold">{points.toLocaleString()} ဒင်္ဂါး</p><p className="text-xs text-white/70">၁ ဒင်္ဂါး = ၁ ကျပ်</p></div>
      </header>
      {message && <p className="rounded-xl border border-[#e2c17d] bg-[#fff6e5] p-3 text-sm text-[#791e30]">{message}</p>}

      <section className="rounded-2xl border border-[#eadcc5] bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-bold text-[#791e30]">လက်ရှိအမှာစာများ</h2><span className="rounded-full bg-[#fff1d2] px-3 py-1 text-xs font-bold">{currentOrders.length} ခု</span></div>
        {currentOrders.length === 0 ? <p className="rounded-xl bg-[#fffaf3] p-5 text-center text-sm text-stone-500">လက်ရှိအမှာစာ မရှိသေးပါ။</p> : <div className="space-y-3">{currentOrders.map(o => {
          const its = itemForOrder(o.id); const steps = ["အမှာစာအသစ်", "ငွေလက်ခံရရှိပါပြီ", "ပို့ဆောင်နေပါပြီ", "လက်ခံရရှိပါပြီ"];
          const active = o.status === "cancelled" ? -1 : o.status === "delivered" ? 3 : o.status === "shipped" ? 2 : ["confirmed","packing"].includes(o.status) || o.payment_status === "paid" ? 1 : 0;
          return <article key={o.id} className="rounded-xl border border-[#eadcc5] p-3">
            <button type="button" onClick={() => setExpanded(expanded === o.id ? "" : o.id)} className="flex w-full items-center justify-between gap-3 text-left"><span><b className="text-[#791e30]">{o.order_number || o.id.slice(0,8)}</b><span className="mt-1 block text-xs text-stone-500">{new Date(o.created_at).toLocaleDateString("en-GB")}</span></span><span className="text-right"><b>{money(o.total_mmk)}</b><span className="mt-1 block text-xs font-bold text-[#916b2d]">{label(o)}　{expanded === o.id ? "▲" : "▼"}</span></span></button>
            {o.status !== "cancelled" && <div className="mt-4 grid grid-cols-4 gap-1">{steps.map((s, idx) => <div key={s} className="text-center"><div className={`mx-auto h-2 rounded-full ${idx <= active ? "bg-[#791e30]" : "bg-[#eadcc5]"}`} /><p className={`mt-1 text-[9px] leading-4 ${idx <= active ? "font-bold text-[#791e30]" : "text-stone-400"}`}>{s}</p></div>)}</div>}
            {o.status === "shipped" && <p className="mt-2 rounded-lg bg-[#fff6e5] p-2 text-center text-xs font-bold text-[#791e30]">အလိုအလျောက် လက်ခံပြီးရန် ကျန်ချိန် {countdown(remaining(o))}</p>}
            {expanded === o.id && <div className="mt-3 border-t border-[#f0e6d7] pt-3"><div className="space-y-2">{its.map(i => <div key={i.id} className="flex items-center gap-3 text-sm">{(i.product_id && productImages[i.product_id]) ? <img src={productImages[i.product_id]} alt={i.product_name_my} className="h-12 w-12 rounded-lg object-cover"/> : <div className="grid h-12 w-12 place-items-center rounded-lg bg-[#f7f1e8]">✦</div>}<div className="min-w-0 flex-1"><p className="font-semibold">{i.product_name_my}</p><p className="text-xs text-stone-500">{i.variant_label || ""} × {i.quantity}</p></div><b className="whitespace-nowrap">{money(i.line_total_mmk)}</b></div>)}</div><p className="mt-3 text-xs text-stone-500">ပို့ရန်လိပ်စာ — {o.delivery_address || "—"}</p>{o.note && <p className="mt-1 text-xs text-stone-500">မှတ်ချက် — {o.note}</p>}
              <div className="mt-3 flex flex-wrap gap-2">{["pending","confirmed","packing"].includes(o.status) && <button disabled={actionBusy === o.id} onClick={() => void orderAction(o,"cancel")} className="rounded-lg border border-red-300 px-3 py-2 text-xs font-bold text-red-700">အမှာစာပယ်ဖျက်ရန်</button>}{o.status === "shipped" && <button disabled={actionBusy === o.id} onClick={() => void orderAction(o,"delivered")} className="rounded-lg bg-[#791e30] px-3 py-2 text-xs font-bold text-white">လက်ခံရရှိပါပြီ</button>}</div>
            </div>}
          </article>;
        })}</div>}
      </section>

      <section className="rounded-2xl border border-[#eadcc5] bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-bold text-[#791e30]">ဈေးခြင်း</h2><span className="text-xs text-stone-500">{cart.length} မျိုး</span></div>
        {cart.length === 0 ? <p className="rounded-xl bg-[#fffaf3] p-5 text-center text-sm text-stone-500">ဈေးခြင်းထဲတွင် ပစ္စည်းမရှိသေးပါ။</p> : <div className="space-y-3">{cart.map((i, idx) => <div key={`${i.product_id}-${i.variant_id}`} className="flex items-center gap-3 border-b border-[#f0e6d7] pb-3 last:border-0">{productImage(i.product_name_my, i.image_url) ? <img src={productImage(i.product_name_my, i.image_url) || ""} alt={i.product_name_my} className="h-14 w-14 rounded-lg object-cover"/> : <div className="grid h-14 w-14 place-items-center rounded-lg bg-[#f7f1e8]">✦</div>}<div className="min-w-0 flex-1"><p className="font-bold">{i.product_name_my}</p><p className="text-xs text-stone-500">{i.variant_label} · {money(i.unit_price_mmk)}</p><div className="mt-1 flex items-center gap-2"><button onClick={() => changeQuantity(idx,-1)} className="h-7 w-7 rounded-md border">−</button><b className="text-sm">{i.quantity}</b><button onClick={() => changeQuantity(idx,1)} className="h-7 w-7 rounded-md border">+</button><button onClick={() => removeCartItem(idx)} className="ml-2 text-xs font-bold text-red-700">ဖယ်ရှား</button></div></div><b className="whitespace-nowrap text-sm">{money(i.quantity * i.unit_price_mmk)}</b></div>)}<div className="flex justify-between border-t border-[#eadcc5] pt-3 font-bold"><span>စုစုပေါင်း</span><span className="text-[#791e30]">{money(cartTotal)}</span></div><button onClick={() => router.push("/checkout")} className="w-full rounded-xl bg-[#791e30] p-3 font-bold text-white">ဈေးခြင်းမှ အမှာစာတင်ရန်</button></div>}
      </section>

      <section className="rounded-2xl border border-[#eadcc5] bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-lg font-bold text-[#791e30]">ဝယ်ယူမှုမှတ်တမ်း</h2><input value={historySearch} onChange={e => setHistorySearch(e.target.value)} placeholder="အမှာစာနံပါတ် / ပစ္စည်းအမည် ရှာရန်" className="mb-3 w-full rounded-lg border p-3 text-sm"/><div className="mb-3 flex gap-2">{(["all","delivered","cancelled"] as Filter[]).map(f => <button key={f} onClick={() => setHistoryFilter(f)} className={`rounded-full px-3 py-2 text-xs font-bold ${historyFilter === f ? "bg-[#791e30] text-white" : "border border-[#eadcc5] bg-white text-[#791e30]"}`}>{f === "all" ? "အားလုံး" : f === "delivered" ? "လက်ခံပြီး" : "ပယ်ဖျက်ပြီး"}</button>)}</div>
        {historyOrders.length === 0 ? <p className="rounded-xl bg-[#fffaf3] p-5 text-center text-sm text-stone-500">မှတ်တမ်း မတွေ့ပါ။</p> : <div className="space-y-4">{historyGroups.map(({ date, orders: dayOrders }) => <div key={date}><h3 className="mb-2 text-xs font-bold text-[#916b2d]">{date}</h3><div className="space-y-2">{dayOrders.map(o => <article key={o.id} className="rounded-xl border border-[#eadcc5] p-3"><button onClick={() => setExpanded(expanded === o.id ? "" : o.id)} className="flex w-full justify-between gap-3 text-left"><span><b className="text-[#791e30]">{o.order_number || o.id.slice(0,8)}</b></span><span className="text-right"><b>{money(o.total_mmk)}</b><span className="mt-1 block text-xs text-[#916b2d]">{label(o)}</span></span></button>{expanded === o.id && <div className="mt-3 space-y-2 border-t pt-3">{itemForOrder(o.id).map(i => <div key={i.id} className="flex items-center gap-2 text-sm">{productImage(i.product_name_my, i.product_id ? productImages[i.product_id] : null) && <img src={productImage(i.product_name_my, i.product_id ? productImages[i.product_id] : null) || ""} alt="" className="h-10 w-10 rounded object-cover"/>}<span className="flex-1">{i.product_name_my} · {i.variant_label} × {i.quantity}</span><b>{money(i.line_total_mmk)}</b></div>)}<button onClick={() => { const previous = itemForOrder(o.id); const next = [...cart]; previous.forEach(i => { const found = next.find(x => x.product_id === i.product_id && x.variant_id === (i.variant_id || "")); if (found) found.quantity += i.quantity; else next.push({ product_id: i.product_id || "", product_name_my: i.product_name_my, variant_id: i.variant_id || "", variant_label: i.variant_label || "", quantity: i.quantity, unit_price_mmk: i.unit_price_mmk, image_url: i.product_id ? productImages[i.product_id] : null }); }); saveCart(next); setMessage("ဈေးခြင်းထဲ ပြန်ထည့်ပြီးပါပြီ။"); }} className="w-full rounded-lg border border-[#b99558] p-2 text-xs font-bold text-[#791e30]">ထပ်မံဝယ်ယူရန်</button></div>}</article>)}</div></div>)}</div>}
      </section>

      <section className="rounded-2xl border border-[#eadcc5] bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-lg font-bold text-[#791e30]">အကောင့်ဆက်တင်များ</h2>
        <div className="mb-4 flex flex-col items-center gap-3 rounded-xl bg-[#fffaf3] p-4">
          <img src={avatarPreview || avatarUrl || "/pyinsara-logo.jpg"} alt="Profile ပုံ" className="h-24 w-24 rounded-full border-2 border-[#b99558] bg-white object-cover"/>
          <input ref={avatarInputRef} type="file" accept="image/*" className="hidden" onChange={e => chooseAvatar(e.target.files?.[0] || null)}/>
          <button type="button" onClick={() => avatarInputRef.current?.click()} className="rounded-lg border border-[#b99558] px-4 py-2 text-sm font-bold text-[#791e30]">Gallery မှ Profile ပုံရွေးရန်</button>
          {avatarFile && <><p className="text-xs text-stone-500">{avatarFile.name}</p><button type="button" disabled={avatarUploading} onClick={() => void uploadAvatar()} className="rounded-lg bg-[#791e30] px-5 py-2 text-sm font-bold text-white disabled:opacity-50">{avatarUploading ? "တင်နေသည်..." : "Profile ပုံ သိမ်းမည်"}</button></>}
        </div>
        <form onSubmit={saveProfile} className="space-y-3"><label className="block text-sm">အမည်<input required value={name} onChange={e => setName(e.target.value)} className="mt-1 w-full rounded-lg border p-3"/></label><label className="block text-sm">ဖုန်းနံပါတ်<input value={phone} readOnly className="mt-1 w-full rounded-lg border bg-stone-50 p-3 text-stone-500"/></label><label className="block text-sm">နေရပ်လိပ်စာ<textarea required value={address} onChange={e => setAddress(e.target.value)} className="mt-1 w-full rounded-lg border p-3"/></label><button disabled={saving} className="w-full rounded-xl bg-[#791e30] p-3 font-bold text-white">{saving ? "သိမ်းဆည်းနေသည်..." : "ကိုယ်ရေးအချက်အလက် သိမ်းမည်"}</button></form>
        <div className="my-4 border-t border-[#eadcc5]"/><h3 className="mb-3 font-bold text-[#791e30]">Password ပြောင်းရန်</h3><form onSubmit={changePassword} className="space-y-3"><input type="password" required value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} placeholder="လက်ရှိ Password" className="w-full rounded-lg border p-3"/><input type="password" required value={newPassword} onChange={e => setNewPassword(e.target.value)} placeholder="Password အသစ် (အနည်းဆုံး ၈ လုံး)" className="w-full rounded-lg border p-3"/><input type="password" required value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} placeholder="Password အသစ် ထပ်ထည့်ပါ" className="w-full rounded-lg border p-3"/><button disabled={saving} className="w-full rounded-xl border border-[#b99558] p-3 font-bold text-[#791e30]">Password ပြောင်းမည်</button></form>
        <div className="my-4 border-t border-[#eadcc5]"/>
        <button type="button" onClick={logout} className="w-full rounded-xl border border-red-300 bg-white p-3 font-bold text-red-700">အကောင့်မှ ထွက်မည်</button>
      </section>
    </div>
  </main>;
}
