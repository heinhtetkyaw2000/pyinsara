"use client";

import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";

type Product = {
  id: string;
  name_my: string;
  base_unit_label: string | null;
  stock_qty: number;
  allow_custom_quantity: boolean;
  custom_min_qty: number;
  custom_max_qty: number;
  custom_step_qty: number;
  price_mmk: number;
};

type Variant = {
  id: string;
  product_id: string;
  name_my: string;
  unit_label: string;
  conversion_qty: number;
  price_mmk: number;
  cost_price_mmk: number;
  is_custom: boolean;
  is_active: boolean;
  sort_order: number;
};

const presets = [
  { name: "၅ ကျပ်သား", unit: "ကျပ်သား", qty: 0.05 },
  { name: "၁၀ ကျပ်သား", unit: "ကျပ်သား", qty: 0.1 },
  { name: "၂၅ ကျပ်သား", unit: "ကျပ်သား", qty: 0.25 },
  { name: "၅၀ ကျပ်သား", unit: "ကျပ်သား", qty: 0.5 },
  ...Array.from({ length: 10 }, (_, i) => ({
    name: `${i + 1} ပိဿာ`,
    unit: "ပိဿာ",
    qty: i + 1,
  })),
  { name: "၂.၅ ပိဿာ", unit: "ပိဿာ", qty: 2.5 },
  { name: "၃.၅ ပိဿာ", unit: "ပိဿာ", qty: 3.5 },
];

const inputClass =
  "mt-2 w-full rounded-xl border border-[#eadfc9] bg-white px-4 py-3 text-sm text-stone-800 outline-none transition focus:border-[#c59b42] focus:ring-2 focus:ring-[#d6b45d]/20";

export default function VariantManager() {
  const [products, setProducts] = useState<Product[]>([]);
  const [productId, setProductId] = useState("");
  const [variants, setVariants] = useState<Variant[]>([]);
  const [name, setName] = useState("");
  const [unit, setUnit] = useState("ပိဿာ");
  const [conversion, setConversion] = useState("1");
  const [price, setPrice] = useState("5000");
  const [cost, setCost] = useState("0");
  const [custom, setCustom] = useState(false);
  const [customEnabled, setCustomEnabled] = useState(true);
  const [minQty, setMinQty] = useState("10.1");
  const [maxQty, setMaxQty] = useState("10000");
  const [stepQty, setStepQty] = useState("0.1");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    loadProducts();
  }, []);

  useEffect(() => {
    if (productId) {
      loadVariants();
      loadCustomSettings();
    } else {
      setVariants([]);
    }
  }, [productId]);

  async function loadProducts() {
    const { data, error } = await supabase
      .from("products")
      .select("id,name_my,base_unit_label,stock_qty,allow_custom_quantity,custom_min_qty,custom_max_qty,custom_step_qty,price_mmk")
      .order("name_my");

    if (error) {
      setMessage("ကုန်ပစ္စည်းများ ဖတ်မရပါ: " + error.message);
      return;
    }

    const rows = (data || []) as Product[];
    setProducts(rows);
    if (rows.length && !productId) setProductId(rows[0].id);
  }

  async function loadVariants() {
    const { data, error } = await supabase
      .from("product_variants")
      .select("*")
      .eq("product_id", productId)
      .order("sort_order", { ascending: true });

    if (error) {
      setMessage("Variant ဖတ်မရပါ: " + error.message);
      return;
    }

    setVariants((data || []) as Variant[]);
  }

  async function loadCustomSettings() {
    const { data, error } = await supabase
      .from("products")
      .select("allow_custom_quantity,custom_min_qty,custom_max_qty,custom_step_qty")
      .eq("id", productId)
      .single();

    if (error || !data) return;

    setCustomEnabled(data.allow_custom_quantity);
    setMinQty(String(data.custom_min_qty));
    setMaxQty(String(data.custom_max_qty));
    setStepQty(String(data.custom_step_qty));
  }

  function choosePreset(preset: typeof presets[number]) {
    setName(preset.name);
    setUnit(preset.unit);
    setConversion(String(preset.qty));
    setPrice(selectedProduct ? String(selectedProduct.price_mmk) : "5000");
    setCustom(false);
  }

  async function addVariant(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!productId || !name.trim() || Number(conversion) <= 0 || Number(price) < 0 || Number(cost) < 0) {
      setMessage("Variant အချက်အလက်များကို မှန်ကန်စွာ ဖြည့်ပါ။");
      return;
    }

    setLoading(true);
    setMessage("");

    const { error } = await supabase.from("product_variants").insert({
      product_id: productId,
      name_my: name.trim(),
      unit_label: unit.trim(),
      conversion_qty: Number(conversion),
      price_mmk: Number(price),
      cost_price_mmk: Number(cost),
      is_custom: custom,
      is_active: true,
      sort_order: variants.length + 1,
    });

    if (error) {
      setMessage("Variant ထည့်မရပါ: " + error.message);
    } else {
      setMessage("Variant အသစ် ထည့်ပြီးပါပြီ။");
      setName("");
      setCustom(false);
      await loadVariants();
    }

    setLoading(false);
  }

  async function updateVariant(
    variant: Variant,
    field: "price_mmk" | "cost_price_mmk" | "is_active",
    value: number | boolean
  ) {
    const { error } = await supabase
      .from("product_variants")
      .update({ [field]: value })
      .eq("id", variant.id);

    if (error) setMessage("ပြင်ဆင်မရပါ: " + error.message);
    else await loadVariants();
  }

  async function deleteVariant(id: string) {
    if (!window.confirm("ဒီ Variant ကို ဖျက်မှာ သေချာပါသလား။")) return;

    const { error } = await supabase
      .from("product_variants")
      .delete()
      .eq("id", id);

    if (error) setMessage("ဖျက်မရပါ: " + error.message);
    else {
      setMessage("Variant ဖျက်ပြီးပါပြီ။");
      await loadVariants();
    }
  }

  async function saveCustomSettings() {
    if (
      Number(minQty) <= 0 ||
      Number(maxQty) < Number(minQty) ||
      Number(stepQty) <= 0
    ) {
      setMessage("စိတ်ကြိုက်ပမာဏ သတ်မှတ်ချက်ကို ပြန်စစ်ပါ။");
      return;
    }

    setLoading(true);

    const { error } = await supabase
      .from("products")
      .update({
        allow_custom_quantity: customEnabled,
        custom_min_qty: Number(minQty),
        custom_max_qty: Number(maxQty),
        custom_step_qty: Number(stepQty),
      })
      .eq("id", productId);

    if (error) setMessage("သိမ်းမရပါ: " + error.message);
    else {
      setMessage("စိတ်ကြိုက်အလေးချိန် သတ်မှတ်ချက် သိမ်းပြီးပါပြီ။");
      await loadProducts();
    }

    setLoading(false);
  }

  const selectedProduct = products.find((p) => p.id === productId);
  const filteredVariants = variants.filter((v) =>
    v.name_my.toLowerCase().includes(search.toLowerCase())
  );

  const money = (value: number) =>
    new Intl.NumberFormat("en-US").format(Number(value || 0)) + " Ks";

  return (
    <section className="mt-8 overflow-hidden rounded-3xl border border-[#eadfc9] bg-white shadow-[0_12px_40px_rgba(80,30,20,0.07)]">
      <div className="relative overflow-hidden bg-gradient-to-br from-[#74121b] via-[#941b27] to-[#a72b32] px-5 py-7 text-white md:px-8">
        <div className="absolute -right-12 -top-16 h-48 w-48 rounded-full border-[25px] border-white/5" />
        <div className="relative">
          <div className="mb-2 text-xs font-bold tracking-[0.25em] text-[#f2d58e]">
            PYINSARA · INVENTORY CONTROL
          </div>
          <h2 className="text-2xl font-black md:text-3xl">
            Variant Management
          </h2>
          <p className="mt-2 text-sm text-white/75">
            အလေးချိန်၊ ဈေးနှုန်းနှင့် စိတ်ကြိုက်ပမာဏ စီမံခန့်ခွဲခြင်း
          </p>
        </div>
      </div>

      <div className="space-y-6 p-4 md:p-7">
        {message && (
          <div className="rounded-xl border border-[#ead7a8] bg-[#fff9e9] px-4 py-3 text-sm font-medium text-[#8f101c]">
            {message}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-[#f0e5d5] bg-[#fffaf3] p-4">
            <div className="text-xs text-stone-500">ရွေးချယ်ထားသော ပစ္စည်း</div>
            <div className="mt-2 text-lg font-black text-[#8f101c]">
              {selectedProduct?.name_my || "မရွေးရသေးပါ"}
            </div>
          </div>
          <div className="rounded-2xl border border-[#f0e5d5] bg-[#fffaf3] p-4">
            <div className="text-xs text-stone-500">စုစုပေါင်း Variant</div>
            <div className="mt-2 text-2xl font-black text-[#8f101c]">
              {variants.length}
            </div>
          </div>
          <div className="rounded-2xl border border-[#f0e5d5] bg-[#fffaf3] p-4">
            <div className="text-xs text-stone-500">မူရင်းလက်ကျန်</div>
            <div className="mt-2 text-2xl font-black text-[#a17a28]">
              {selectedProduct?.stock_qty ?? 0}
              <span className="ml-1 text-sm font-semibold">
                {selectedProduct?.base_unit_label || "ယူနစ်"}
              </span>
            </div>
          </div>
        </div>

        <div>
          <label className="mb-2 block text-sm font-bold text-stone-700">
            ကုန်ပစ္စည်း ရွေးချယ်ပါ
          </label>
          <select
            className={inputClass}
            value={productId}
            onChange={(e) => setProductId(e.target.value)}
          >
            {products.map((p) => (
              <option key={p.id} value={p.id}>{p.name_my}</option>
            ))}
          </select>
          <p className="mt-2 text-xs text-stone-400">
            Variant အားလုံးသည် ရွေးချယ်ထားသော ကုန်ပစ္စည်း၏ လက်ကျန်ကို မျှဝေသုံးရန် ရည်ရွယ်ထားပါသည်။
          </p>
        </div>

        <div className="rounded-2xl border border-[#eadfc9] p-4 md:p-5">
          <div className="mb-4 flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-[#fff1d2] text-xl">⚖️</div>
            <div>
              <h3 className="font-black text-[#8f101c]">အလေးချိန် အမြန်ရွေးချယ်ရန်</h3>
              <p className="text-xs text-stone-500">နှိပ်လိုက်ရုံဖြင့် အချက်အလက်ဖြည့်ပေးမည်</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {presets.map((preset) => (
              <button
                key={preset.name}
                type="button"
                onClick={() => choosePreset(preset)}
                className="rounded-full border border-[#d7bd82] bg-[#fffaf0] px-4 py-2.5 text-sm font-bold text-[#8f101c] transition hover:border-[#8f101c] hover:bg-[#8f101c] hover:text-white"
              >
                {preset.name}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={addVariant} className="rounded-2xl bg-[#fffaf5] p-4 md:p-5">
          <h3 className="mb-4 font-black text-[#8f101c]">＋ Variant အသစ်ထည့်ရန်</h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <label className="text-sm font-bold text-stone-600">
              Variant အမည်
              <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} placeholder="ဥပမာ - ၁ ပိဿာ" required />
            </label>
            <label className="text-sm font-bold text-stone-600">
              ယူနစ်
              <input className={inputClass} value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="ပိဿာ / ဘူး / ထုပ်" required />
            </label>
            <label className="text-sm font-bold text-stone-600">
              မူရင်းယူနစ်သို့ ပြောင်းလဲပမာဏ
              <input className={inputClass} type="number" min="0.0001" step="0.0001" value={conversion} onChange={(e) => setConversion(e.target.value)} required />
            </label>
            <label className="text-sm font-bold text-stone-600">
              ရောင်းဈေး (MMK)
              <input className={inputClass} type="number" min="0" value={price} onChange={(e) => setPrice(e.target.value)} required />
            </label>
            <label className="text-sm font-bold text-stone-600">
              ကုန်ကျစရိတ် (MMK)
              <input className={inputClass} type="number" min="0" value={cost} onChange={(e) => setCost(e.target.value)} required />
            </label>
            <label className="flex items-center gap-3 rounded-xl border border-[#eadfc9] bg-white px-4 py-3 text-sm font-bold text-stone-700">
              <input type="checkbox" checked={custom} onChange={(e) => setCustom(e.target.checked)} className="h-5 w-5 accent-[#8f101c]" />
              စိတ်ကြိုက် Variant
            </label>
          </div>
          <button disabled={loading} className="mt-5 w-full rounded-xl bg-[#8f101c] px-6 py-3.5 font-bold text-white shadow-lg shadow-red-900/10 transition hover:bg-[#74121b] disabled:opacity-50 sm:w-auto">
            {loading ? "သိမ်းဆည်းနေသည်..." : "＋ Variant ထည့်မည်"}
          </button>
        </form>

        <div className="overflow-hidden rounded-2xl border border-[#eadfc9]">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-[#fff8eb] p-4">
            <div>
              <h3 className="font-black text-[#8f101c]">Variant စာရင်း</h3>
              <p className="text-xs text-stone-500">ဈေးနှုန်း၊ ကုန်ကျစရိတ်နှင့် ရောင်းချမှုအခြေအနေ ပြင်နိုင်သည်</p>
            </div>
            <input
              className="w-full rounded-xl border border-[#e7d9c5] bg-white px-3 py-2 text-sm outline-none sm:w-56"
              placeholder="Variant ရှာရန်..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="bg-[#8f101c] text-white">
                <tr>
                  <th className="p-3">အမည်</th>
                  <th className="p-3">ပြောင်းလဲပမာဏ</th>
                  <th className="p-3">ရောင်းဈေး</th>
                  <th className="p-3">ကုန်ကျစရိတ်</th>
                  <th className="p-3">အခြေအနေ</th>
                  <th className="p-3">လုပ်ဆောင်ချက်</th>
                </tr>
              </thead>
              <tbody>
                {filteredVariants.map((v) => (
                  <tr key={v.id} className="border-b border-stone-100 transition hover:bg-[#fffaf3]">
                    <td className="p-3 font-bold text-stone-800">
                      {v.name_my}
                      {v.is_custom && <span className="ml-2 rounded-full bg-[#fff0ce] px-2 py-1 text-[10px] text-[#997020]">CUSTOM</span>}
                    </td>
                    <td className="p-3">{v.conversion_qty} {selectedProduct?.base_unit_label || "ယူနစ်"}</td>
                    <td className="p-3">
                      <input className="w-28 rounded-lg border border-[#eadfc9] p-2" type="number" min="0" defaultValue={v.price_mmk} onBlur={(e) => { if (Number(e.target.value) !== Number(v.price_mmk)) updateVariant(v, "price_mmk", Number(e.target.value)); }} />
                    </td>
                    <td className="p-3">
                      <input className="w-28 rounded-lg border border-[#eadfc9] p-2" type="number" min="0" defaultValue={v.cost_price_mmk} onBlur={(e) => { if (Number(e.target.value) !== Number(v.cost_price_mmk)) updateVariant(v, "cost_price_mmk", Number(e.target.value)); }} />
                    </td>
                    <td className="p-3">
                      <button onClick={() => updateVariant(v, "is_active", !v.is_active)} className={`rounded-full px-3 py-2 text-xs font-bold ${v.is_active ? "bg-green-50 text-green-700" : "bg-stone-100 text-stone-500"}`}>
                        {v.is_active ? "● ရောင်းချနေ" : "○ ပိတ်ထား"}
                      </button>
                    </td>
                    <td className="p-3">
                      <button onClick={() => deleteVariant(v.id)} className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-100">ဖျက်ရန်</button>
                    </td>
                  </tr>
                ))}
                {filteredVariants.length === 0 && (
                  <tr><td colSpan={6} className="p-10 text-center text-stone-400">Variant မရှိသေးပါ။ အပေါ်မှ ထည့်နိုင်ပါသည်။</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-2xl border border-[#eadfc9] bg-gradient-to-br from-white to-[#fffaf0] p-4 md:p-6">
          <div className="flex items-center gap-3">
            <div className="grid h-11 w-11 place-items-center rounded-xl bg-[#fff0d0] text-xl">✦</div>
            <div>
              <h3 className="font-black text-[#8f101c]">စိတ်ကြိုက်အလေးချိန် သတ်မှတ်ချက်</h3>
              <p className="text-xs text-stone-500">ဖောက်သည်များ ကိုယ်တိုင်ရွေးချယ်နိုင်မည့် ပမာဏ</p>
            </div>
          </div>
          <label className="mt-5 flex items-center gap-3 rounded-xl bg-white p-4 text-sm font-bold text-stone-700">
            <input type="checkbox" checked={customEnabled} onChange={(e) => setCustomEnabled(e.target.checked)} className="h-5 w-5 accent-[#8f101c]" />
            စိတ်ကြိုက်ပမာဏ ရွေးချယ်ခွင့် ဖွင့်ထားမည်
          </label>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <label className="text-sm font-bold text-stone-600">အနည်းဆုံးပမာဏ
              <input className={inputClass} type="number" min="0.01" step="0.1" value={minQty} onChange={(e) => setMinQty(e.target.value)} />
            </label>
            <label className="text-sm font-bold text-stone-600">အများဆုံးပမာဏ
              <input className={inputClass} type="number" min="0.01" step="0.1" value={maxQty} onChange={(e) => setMaxQty(e.target.value)} />
            </label>
            <label className="text-sm font-bold text-stone-600">တိုးသည့်အဆင့်
              <input className={inputClass} type="number" min="0.01" step="0.1" value={stepQty} onChange={(e) => setStepQty(e.target.value)} />
            </label>
          </div>
          <button onClick={saveCustomSettings} disabled={loading} className="mt-5 w-full rounded-xl border border-[#b89443] bg-[#fff5dc] px-5 py-3 font-bold text-[#8f101c] transition hover:bg-[#f8e8bd] disabled:opacity-50 sm:w-auto">
            {loading ? "သိမ်းဆည်းနေသည်..." : "သတ်မှတ်ချက် သိမ်းမည်"}
          </button>
        </div>
      </div>
    </section>
  );
}
