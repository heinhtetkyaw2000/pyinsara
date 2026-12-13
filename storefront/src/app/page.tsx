"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import OwlLoader from "@/components/owl-loader";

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
  { name: "အမှုန့်များ", icon: "powder", color: "from-amber-100 to-orange-50" },
  { name: "ငါးပိငါးခြောက်", icon: "fish", color: "from-rose-100 to-orange-50" },
  { name: "သောက်စရာ", icon: "drink", color: "from-emerald-100 to-teal-50" },
  { name: "စားစရာ", icon: "food", color: "from-yellow-100 to-amber-50" },
];



function CategoryIcon({ type }: { type: string }) {
  const common = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.7,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };

  return (
    <svg viewBox="0 0 48 48" className="h-8 w-8" {...common}>
      {type === "powder" && (
        <>
          <path d="M7 25h34c-2 10-8 15-17 15S9 35 7 25Z" />
          <path d="M12 20c3-5 7-7 12-7s9 2 12 7" />
          <path d="M17 9l2-3m7 4 1-4m6 7 3-3" />
          <path d="M15 29h18" />
        </>
      )}
      {type === "fish" && (
        <>
          <path d="M5 24c7-10 22-13 32 0-10 13-25 10-32 0Z" />
          <path d="m36 24 8-8v16l-8-8Z" />
          <circle cx="15" cy="21" r="1.5" />
          <path d="M22 17c-3 4-3 10 0 14" />
        </>
      )}
      {type === "drink" && (
        <>
          <path d="M12 14h24l-3 27H15l-3-27Z" />
          <path d="M17 22h14" />
          <path d="m27 14 5-9" />
          <path d="M32 5h5" />
        </>
      )}
      {type === "food" && (
        <>
          <path d="M11 7v13m-5-13v9c0 4 10 4 10 0V7m-5 13v21" />
          <path d="M31 7c-6 7-6 15 0 17v17m0-17c6-2 6-10 0-17Z" />
        </>
      )}
    </svg>
  );
}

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
    setSearch(new URLSearchParams(window.location.search).get("q") || "");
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
              <div className="w-12 h-12 rounded-2xl bg-[#F7F1E8] text-[#861D2B] grid place-items-center shadow-sm ring-1 ring-[#B99558]/30">
                <CategoryIcon type={c.icon} />
              </div>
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

        {error && <p className="text-sm text-red-600 bg-red-50 p-4 rounded-xl">{error}</p>}

        {loading ? (
          <OwlLoader className="!min-h-[180px]" />
        ) : filtered.length === 0 ? (
          <div className="bg-white rounded-3xl border border-[#eee5d6] py-16 text-center">
            <div className="text-4xl text-[#bd9856]">✧</div>
            <p className="font-bold text-[#861D2B] mt-4">ကုန်ပစ္စည်း မတွေ့ရှိပါ။</p>
            <button onClick={() => { setCategory("အားလုံး"); setSearch(""); }} className="text-sm text-[#9b7540] mt-3">ပြန်လည်ရှာဖွေရန်</button>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
            {filtered.map(p => (
              <a href={`/product/${p.id}`} key={p.id} className={`group bg-white rounded-2xl sm:rounded-3xl overflow-hidden border border-[#B99558]/50 shadow-md hover:shadow-xl hover:-translate-y-1 transition ${Number(p.stock_qty || 0) <= 0 ? "opacity-70" : ""}`}>
                <div className="aspect-square bg-[#F7F1E8] relative overflow-hidden">
                  {p.image_url ? <img src={p.image_url} alt={p.name_my || p.name} className={`w-full h-full object-cover transition duration-500 ${Number(p.stock_qty || 0) <= 0 ? "opacity-55 grayscale-[20%]" : "group-hover:scale-105"}`} /> : <div className={`w-full h-full grid place-items-center text-5xl text-[#B99558] ${Number(p.stock_qty || 0) <= 0 ? "opacity-55" : ""}`}>✦</div>}
                  <span className="absolute top-3 left-3 bg-white/90 text-[#861D2B] rounded-full px-2.5 py-1 text-[9px] font-black">PYINSARA</span>
                  {Number(p.stock_qty || 0) <= 0 && <span className="absolute inset-x-0 bottom-0 bg-[#302326]/75 text-white text-center py-2 text-xs font-black tracking-wide">ပစ္စည်းပြတ်နေသည် · OUT OF STOCK</span>}
                </div>
                <div className="p-3 sm:p-4">
                  <h3 className="font-bold text-sm text-[#4b3035] line-clamp-2 min-h-10">{p.name_my || p.name}</h3>
                  <div className="text-[#861D2B] font-black mt-2 text-sm">{p.price_mmk ? money(p.price_mmk) : "ဈေးနှုန်းကြည့်ရန်"}</div>
                  <div className="flex justify-between items-center mt-3 pt-3 border-t border-[#f1ece4]">
                    <span className={`text-[10px] font-bold ${Number(p.stock_qty || 0) > 0 ? "text-emerald-700" : "text-gray-500"}`}>{Number(p.stock_qty || 0) > 0 ? "လက်ကျန်ရှိ" : "ပစ္စည်းပြတ်နေသည်"}</span>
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
