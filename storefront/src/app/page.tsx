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
    <main className="min-h-screen bg-[#F7F1E8] text-[#302326] pb-24">
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-9">
        <div className="flex justify-between items-end gap-3 mb-6">
          <div>
            <div className="text-[10px] tracking-[.3em] text-[#B99558] font-bold">SHOP BY CATEGORY</div>
            <h2 className="text-2xl sm:text-3xl font-black text-[#861D2B] mt-2">အမျိုးအစားများ</h2>
          </div>
          <a href="/products" className="text-xs font-bold text-[#9A713C]">အားလုံးကြည့်ရန် →</a>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
          {categories.map(c => (
            <button key={c.name} onClick={() => { setCategory(c.name); document.getElementById("products")?.scrollIntoView({ behavior: "smooth" }); }} className={`rounded-3xl bg-gradient-to-br ${c.color} border border-white p-5 sm:p-7 text-left hover:-translate-y-1 transition shadow-sm`}>
              <div className="w-12 h-12 rounded-2xl bg-[#F7F1E8] text-[#861D2B] grid place-items-center text-2xl shadow-sm">{c.icon}</div>
              <div className="font-black text-[#861D2B] mt-5 text-sm sm:text-base">{c.name}</div>
              <div className="text-[10px] text-[#927653] mt-2">ယခုကြည့်ရန် →</div>
            </button>
          ))}
        </div>
      </section>

      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-5" id="products">
        <div className="flex flex-wrap justify-between items-end gap-4 mb-6">
          <div>
            <div className="text-[10px] tracking-[.3em] text-[#B99558] font-bold">OUR COLLECTION</div>
            <h2 className="text-2xl sm:text-3xl font-black text-[#861D2B] mt-2">ရွေးချယ်ဝယ်ယူရန်</h2>
          </div>
          <a href="/products" className="text-sm font-bold text-[#9A713C]">ပစ္စည်းအားလုံး →</a>
        </div>

        <div className="flex flex-wrap gap-2 mb-6">
          {["အားလုံး", ...categories.map(c => c.name)].map(c => (
            <button key={c} onClick={() => setCategory(c)} className={`rounded-full px-5 py-2.5 text-xs font-bold ${category === c ? "bg-[#861D2B] text-[#F7F1E8] border border-[#B99558]" : "bg-white border border-[#B99558]/50 text-[#5A4548]"}`}>{c}</button>
          ))}
        </div>

        <div className="relative mb-6">
      <input
        value={search}
        onChange={e => setSearch(e.target.value)}
        placeholder="ကုန်ပစ္စည်းအမည်ဖြင့် ရှာဖွေပါ..."
        className="w-full rounded-2xl border border-[#B99558] bg-white py-4 pl-4 pr-20 text-sm text-[#302326] outline-none placeholder:text-[#9B8580] focus:border-[#861D2B] focus:ring-2 focus:ring-[#B99558]/25"
      />
      {search && (
        <button
          type="button"
          onClick={() => setSearch("")}
          aria-label="ရှာဖွေမှုဖျက်ရန်"
          className="absolute right-12 top-1/2 -translate-y-1/2 text-lg text-[#9B8580]"
        >
          ×
        </button>
      )}
      <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xl text-[#861D2B]">🔍</span>
    </div>

        {error && <p className="text-sm text-red-600 bg-red-50 p-4 rounded-xl">{error}</p>}

        {loading ? (
          <div className="py-20 text-center text-[#861D2B] font-bold">ပစ္စည်းများ ရယူနေသည်...</div>
        ) : filtered.length === 0 ? (
          <div className="bg-white rounded-3xl border border-[#eee5d6] py-16 text-center">
            <div className="text-4xl text-[#bd9856]">✧</div>
            <p className="font-bold text-[#861D2B] mt-4">ကုန်ပစ္စည်း မတွေ့ရှိပါ။</p>
            <button onClick={() => { setCategory("အားလုံး"); setSearch(""); }} className="text-sm text-[#9b7540] mt-3">ပြန်လည်ရှာဖွေရန်</button>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
            {filtered.map(p => (
              <a href={`/product/${p.id}`} key={p.id} className="group bg-white rounded-2xl sm:rounded-3xl overflow-hidden border border-[#B99558]/50 shadow-md hover:shadow-xl hover:-translate-y-1 transition">
                <div className="aspect-square bg-[#F7F1E8] relative overflow-hidden">
                  {p.image_url ? <img src={p.image_url} alt={p.name_my || p.name} className="w-full h-full object-cover group-hover:scale-105 transition duration-500" /> : <div className="w-full h-full grid place-items-center text-5xl text-[#B99558]">✦</div>}
                  <span className="absolute top-3 left-3 bg-white/90 text-[#861D2B] rounded-full px-2.5 py-1 text-[9px] font-black">PYINSARA</span>
                </div>
                <div className="p-3 sm:p-4">
                  <h3 className="font-bold text-sm text-[#4b3035] line-clamp-2 min-h-10">{p.name_my || p.name}</h3>
                  <div className="text-[#861D2B] font-black mt-2 text-sm">{p.price_mmk ? money(p.price_mmk) : "ဈေးနှုန်းကြည့်ရန်"}</div>
                  <div className="flex justify-between items-center mt-3 pt-3 border-t border-[#f1ece4]">
                    <span className="text-[10px] text-gray-400">{Number(p.stock_qty || 0) > 0 ? "လက်ကျန်ရှိ" : "စစ်ဆေးရန်"}</span>
                    <span className="w-8 h-8 rounded-xl bg-[#861D2B] text-white grid place-items-center">→</span>
                  </div>
                </div>
              </a>
            ))}
          </div>
        )}
      </section>

    </main>
  );
}
