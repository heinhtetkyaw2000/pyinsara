"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type Product = {
  id: string;
  name: string;
  name_my?: string;
  description?: string | null;
  price_mmk?: number;
  image_url?: string | null;
  image_path?: string | null;
  stock_qty?: number;
  category_id?: string | null;
  is_active?: boolean;
};

const categories = [
  { name: "အမှုန့်များ", icon: "✦", color: "from-amber-100 to-orange-50" },
  { name: "ငါးပိငါးခြောက်", icon: "♨", color: "from-rose-100 to-orange-50" },
  { name: "သောက်စရာ", icon: "♧", color: "from-emerald-100 to-teal-50" },
  { name: "စားစရာ", icon: "❖", color: "from-yellow-100 to-amber-50" },
];

const quickLinks = [
  { href: "/social", icon: "◎", title: "Social", sub: "Community" },
  { href: "/chat", icon: "☏", title: "Chat", sub: "Message" },
  { href: "/wallet", icon: "♧", title: "Wallet", sub: "My Balance" },
  { href: "/dhamma", icon: "✧", title: "သစ္စာဓမ္မ", sub: "MP3 · PDF" },
];

const money = (value: number) =>
  new Intl.NumberFormat("en-US").format(Number(value || 0)) + " MMK";

export default function HomePage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [cartCount, setCartCount] = useState(0);
  const [category, setCategory] = useState("အားလုံး");
  const [error, setError] = useState("");

  useEffect(() => {
    loadProducts();
    try {
      const cart = JSON.parse(localStorage.getItem("pyinsara-cart") || "[]");
      setCartCount(Array.isArray(cart) ? cart.reduce((n: number, x: any) => n + Number(x.quantity || 1), 0) : 0);
    } catch {}
  }, []);

  async function loadProducts() {
    setLoading(true);
    const { data, error } = await supabase
      .from("products")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      setError(error.message);
      setLoading(false);
      return;
    }

    const active = (data || []).filter((p: any) => p.is_active !== false);
    const prepared = await Promise.all(active.map(async (p: any) => {
      let image = p.image_url || "";
      const path = p.image_path || p.image || null;

      if (!image && path) {
        const { data: signed } = await supabase.storage
          .from("product-images")
          .createSignedUrl(path, 3600);
        image = signed?.signedUrl || "";
      }

      return { ...p, image_url: image };
    }));

    setProducts(prepared);
    setLoading(false);
  }

  const filtered = products.filter(p => {
    const name = p.name_my || p.name || "";
    const matchesSearch = name.toLowerCase().includes(search.toLowerCase());
    const matchesCategory = category === "အားလုံး" || name.includes(category) ||
      String(p.category_id || "").includes(category);
    return matchesSearch && matchesCategory;
  });

  return (
    <main className="min-h-screen bg-[#faf8f3] text-[#35282b] pb-24">
      <div className="bg-[#4c101f] text-center text-[#f1d99e] text-[11px] py-2 tracking-wider">
        ✦ ထွန်းအမှုန့်စုံ · မြန်မာနိုင်ငံအနှံ့ ပို့ဆောင်ပေးနေပါပြီ ✦
      </div>

      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xl border-b border-[#eee4d4]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-[76px] flex items-center justify-between gap-3">
          <a href="/" className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#791e30] to-[#4c101f] text-[#f0d18d] flex items-center justify-center text-2xl shadow-md">✦</div>
            <div className="min-w-0">
              <div className="text-[#791e30] font-black text-xl leading-tight">Pyinsara</div>
              <div className="text-[10px] text-[#9a7540] tracking-wider">ထွန်းအမှုန့်စုံ</div>
            </div>
          </a>
          <nav className="hidden lg:flex items-center gap-7 text-sm font-bold text-gray-600">
            <a href="/" className="text-[#791e30]">ပင်မ</a>
            <a href="/products" className="hover:text-[#791e30]">ပစ္စည်းများ</a>
            <a href="/orders" className="hover:text-[#791e30]">အော်ဒါများ</a>
            <a href="/social" className="hover:text-[#791e30]">Social</a>
            <a href="/dhamma" className="hover:text-[#791e30]">သစ္စာဓမ္မ</a>
          </nav>
          <div className="flex items-center gap-2">
            <a href="/account" className="hidden sm:flex w-10 h-10 rounded-xl bg-[#f7f0e5] text-[#791e30] items-center justify-center">♙</a>
            <a href="/cart" className="relative w-11 h-11 rounded-xl bg-[#791e30] text-white flex items-center justify-center text-xl shadow-md">
              ♧
              {cartCount > 0 && <span className="absolute -top-2 -right-2 bg-[#d8b66e] text-[#4c101f] text-[10px] font-black rounded-full min-w-5 h-5 px-1 grid place-items-center">{cartCount}</span>}
            </a>
          </div>
        </div>
      </header>

      <section className="relative overflow-hidden bg-gradient-to-br from-[#48101e] via-[#741c30] to-[#a13c43] text-white">
        <div className="absolute -right-24 -top-28 w-96 h-96 rounded-full border border-[#e7c77f]/20" />
        <div className="absolute right-10 -bottom-48 w-96 h-96 rounded-full border border-[#e7c77f]/20" />
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-16 sm:py-24 relative grid lg:grid-cols-2 gap-12 items-center">
          <div>
            <div className="inline-flex items-center gap-2 border border-[#e9ce8e]/40 bg-white/10 rounded-full px-4 py-2 text-xs text-[#f0d79f]">
              <span>✦</span> QUALITY · TRUST · TRADITION
            </div>
            <h1 className="text-4xl sm:text-6xl font-black leading-[1.2] mt-7">
              အရည်အသွေးကောင်း<br />
              <span className="text-[#f0d18d]">ရွေးချယ်ဝယ်ယူပါ</span>
            </h1>
            <p className="text-white/75 leading-7 mt-6 max-w-lg text-sm sm:text-base">
              ထွန်းအမှုန့်စုံမှ အမှုန့်မျိုးစုံ၊ ငါးပိငါးခြောက်နှင့် နေ့စဉ်စားသောက်ကုန်များကို တစ်နေရာတည်းတွင် အဆင်ပြေစွာ ဝယ်ယူလိုက်ပါ။
            </p>
            <div className="flex flex-wrap gap-3 mt-8">
              <a href="/products" className="bg-[#edcf8c] text-[#511323] rounded-xl px-7 py-4 font-black text-sm shadow-xl hover:bg-white transition">ဈေးဝယ်စတင်ရန် →</a>
              <a href="/orders" className="border border-white/30 bg-white/10 rounded-xl px-6 py-4 font-bold text-sm hover:bg-white/20 transition">အော်ဒါကြည့်ရန်</a>
            </div>
            <div className="flex flex-wrap gap-7 mt-10 text-xs text-white/70">
              <span>✦ အရည်အသွေးကို ဦးစားပေး</span>
              <span>✦ မြန်မာနိုင်ငံအနှံ့ ပို့ဆောင်</span>
            </div>
          </div>
          <div className="relative">
            <div className="rounded-[2rem] border border-[#e9ce8e]/40 bg-gradient-to-br from-white/15 to-white/5 backdrop-blur-sm p-5 sm:p-8 shadow-2xl">
              <div className="rounded-[1.5rem] bg-[#faf5e9] p-7 sm:p-10 text-center text-[#641a2a]">
                <div className="text-[#b38b4c] text-5xl">✦</div>
                <div className="text-xs tracking-[.35em] text-[#9c7740] mt-5">THOON · QUALITY GOODS</div>
                <h2 className="text-3xl sm:text-4xl font-black mt-4">ထွန်းအမှုန့်စုံ</h2>
                <div className="w-20 h-[2px] bg-[#c5a365] mx-auto my-5" />
                <p className="text-sm text-[#846b4d]">အရသာကောင်းမွန်မှုကို ယုံကြည်စိတ်ချစွာ</p>
                <div className="flex justify-center gap-3 mt-7">
                  {["✦", "❖", "♧", "✧"].map((x,i) => <div key={i} className="w-12 h-12 rounded-2xl bg-[#791e30] text-[#f0d18d] grid place-items-center text-xl">{x}</div>)}
                </div>
              </div>
            </div>
            <div className="absolute -bottom-5 -left-3 sm:-left-8 rounded-2xl bg-white text-[#791e30] px-5 py-4 shadow-xl">
              <div className="text-[10px] tracking-widest text-[#b18a4c]">PYINSARA</div>
              <div className="font-black mt-1">Shopping Made Easy ✦</div>
            </div>
          </div>
        </div>
      </section>

      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
        <div className="flex justify-between items-end gap-3 mb-6">
          <div>
            <div className="text-[10px] tracking-[.3em] text-[#b18a4c] font-bold">SHOP BY CATEGORY</div>
            <h2 className="text-2xl sm:text-3xl font-black text-[#641a2a] mt-2">အမျိုးအစားများ</h2>
          </div>
          <a href="/products" className="text-xs font-bold text-[#8d6536]">အားလုံးကြည့်ရန် →</a>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
          {categories.map(c => (
            <button key={c.name} onClick={() => { setCategory(c.name); document.getElementById("products")?.scrollIntoView({ behavior: "smooth" }); }} className={`rounded-3xl bg-gradient-to-br ${c.color} border border-white p-5 sm:p-7 text-left hover:-translate-y-1 transition shadow-sm`}>
              <div className="w-12 h-12 rounded-2xl bg-white/80 text-[#791e30] grid place-items-center text-2xl shadow-sm">{c.icon}</div>
              <div className="font-black text-[#641a2a] mt-5 text-sm sm:text-base">{c.name}</div>
              <div className="text-[10px] text-[#927653] mt-2">ယခုကြည့်ရန် →</div>
            </button>
          ))}
        </div>
      </section>

      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-5" id="products">
        <div className="flex flex-wrap justify-between items-end gap-4 mb-6">
          <div>
            <div className="text-[10px] tracking-[.3em] text-[#b18a4c] font-bold">OUR COLLECTION</div>
            <h2 className="text-2xl sm:text-3xl font-black text-[#641a2a] mt-2">ရွေးချယ်ဝယ်ယူရန်</h2>
          </div>
          <a href="/products" className="text-sm font-bold text-[#8d6536]">ပစ္စည်းအားလုံး →</a>
        </div>

        <div className="flex flex-wrap gap-2 mb-6">
          {["အားလုံး", ...categories.map(c => c.name)].map(c => (
            <button key={c} onClick={() => setCategory(c)} className={`rounded-full px-5 py-2.5 text-xs font-bold ${category === c ? "bg-[#791e30] text-white" : "bg-white border border-[#e9dfd0] text-gray-500"}`}>{c}</button>
          ))}
        </div>

        <div className="relative mb-6">
          <span className="absolute left-4 top-1/2 -translate-y-1/2 text-[#a17b46]">⌕</span>
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="ကုန်ပစ္စည်းအမည်ဖြင့် ရှာဖွေပါ..." className="w-full rounded-2xl border border-[#e9dfd0] bg-white py-4 pl-11 pr-4 outline-none focus:border-[#b58b4a] text-sm" />
        </div>

        {error && <p className="text-sm text-red-600 bg-red-50 p-4 rounded-xl">{error}</p>}

        {loading ? (
          <div className="py-20 text-center text-[#791e30] font-bold">ပစ္စည်းများ ရယူနေသည်...</div>
        ) : filtered.length === 0 ? (
          <div className="bg-white rounded-3xl border border-[#eee5d6] py-16 text-center">
            <div className="text-4xl text-[#bd9856]">✧</div>
            <p className="font-bold text-[#791e30] mt-4">ကုန်ပစ္စည်း မတွေ့ရှိပါ။</p>
            <button onClick={() => { setCategory("အားလုံး"); setSearch(""); }} className="text-sm text-[#9b7540] mt-3">ပြန်လည်ရှာဖွေရန်</button>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
            {filtered.map(p => (
              <a href={`/product/${p.id}`} key={p.id} className="group bg-white rounded-2xl sm:rounded-3xl overflow-hidden border border-[#eee5d6] shadow-sm hover:shadow-xl hover:-translate-y-1 transition">
                <div className="aspect-square bg-[#f6f1e8] relative overflow-hidden">
                  {p.image_url ? <img src={p.image_url} alt={p.name_my || p.name} className="w-full h-full object-cover group-hover:scale-105 transition duration-500" /> : <div className="w-full h-full grid place-items-center text-5xl text-[#c8ad7b]">✦</div>}
                  <span className="absolute top-3 left-3 bg-white/90 text-[#791e30] rounded-full px-2.5 py-1 text-[9px] font-black">PYINSARA</span>
                </div>
                <div className="p-3 sm:p-4">
                  <h3 className="font-bold text-sm text-[#4b3035] line-clamp-2 min-h-10">{p.name_my || p.name}</h3>
                  <div className="text-[#791e30] font-black mt-2 text-sm">{p.price_mmk ? money(p.price_mmk) : "ဈေးနှုန်းကြည့်ရန်"}</div>
                  <div className="flex justify-between items-center mt-3 pt-3 border-t border-[#f1ece4]">
                    <span className="text-[10px] text-gray-400">{Number(p.stock_qty || 0) > 0 ? "လက်ကျန်ရှိ" : "စစ်ဆေးရန်"}</span>
                    <span className="w-8 h-8 rounded-xl bg-[#791e30] text-white grid place-items-center">→</span>
                  </div>
                </div>
              </a>
            ))}
          </div>
        )}
      </section>

      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
        <div className="rounded-[2rem] bg-gradient-to-r from-[#4c101f] to-[#8c2d3b] p-6 sm:p-10 text-white">
          <div className="text-[10px] tracking-[.3em] text-[#edcf8c]">MORE THAN SHOPPING</div>
          <h2 className="text-2xl sm:text-3xl font-black mt-3">Pyinsara Community</h2>
          <p className="text-white/65 text-sm mt-2">ဈေးဝယ်ခြင်းအပြင် မိတ်ဆွေများနှင့် ချိတ်ဆက်နိုင်သော နေရာတစ်ခု။</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-7">
            {quickLinks.map(link => (
              <a key={link.href} href={link.href} className="rounded-2xl bg-white/10 border border-white/15 p-4 hover:bg-white/20 transition">
                <div className="text-2xl text-[#edcf8c]">{link.icon}</div>
                <div className="font-black text-sm mt-3">{link.title}</div>
                <div className="text-[10px] text-white/55 mt-1">{link.sub}</div>
              </a>
            ))}
          </div>
        </div>
      </section>

      <footer className="border-t border-[#e9dfd0] bg-white mt-8">
        <div className="max-w-7xl mx-auto px-5 py-8 flex flex-col sm:flex-row justify-between gap-4">
          <div>
            <div className="font-black text-xl text-[#791e30]">Pyinsara ✦</div>
            <div className="text-xs text-gray-400 mt-1">ထွန်းအမှုန့်စုံ · အရည်အသွေးကို ဦးစားပေး</div>
          </div>
          <div className="flex flex-wrap gap-5 text-xs text-gray-500">
            <a href="/products">ပစ္စည်းများ</a>
            <a href="/orders">အော်ဒါများ</a>
            <a href="/account">အကောင့်</a>
            <a href="/chat">ဆက်သွယ်ရန်</a>
          </div>
        </div>
        <div className="text-center text-[10px] text-gray-400 pb-5">© Pyinsara · All rights reserved</div>
      </footer>
    </main>
  );
}
