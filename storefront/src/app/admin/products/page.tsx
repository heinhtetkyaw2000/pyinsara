"use client";

import OwlLoader from "@/components/owl-loader";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type Product = {
  id: string;
  name_my: string;
  description_my: string | null;
  sku: string | null;
  barcode?: string | null;
  price_mmk: number;
  cost_price_mmk: number;
  stock_qty: number;
  unit_label: string;
  base_unit_label: string | null;
  image_url: string | null;
  is_active: boolean;
  allow_custom_quantity: boolean;
  custom_min_qty: number;
  custom_max_qty: number;
  custom_step_qty: number;
};

type ProductVariant = {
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

const emptyForm = {
  name_my: "",
  description_my: "",
  sku: "",
  barcode: "",
  price_mmk: "0",
  cost_price_mmk: "0",
  stock_qty: "0",
  unit_label: "ပိဿာ",
  base_unit_label: "ပိဿာ",
  image_url: "",
  allow_custom_quantity: false,
  custom_min_qty: "10.1",
  custom_max_qty: "10000",
  custom_step_qty: "0.1",
};

const emptyVariant = {
  name_my: "",
  unit_label: "",
  conversion_qty: "",
  price_mmk: "0",
  cost_price_mmk: "0",
  is_custom: false,
  is_active: true,
};

const money = (n: number) =>
  `${Number(n || 0).toLocaleString("en-US")} ကျပ်`;

const quantity = (n: number) =>
  Number(n || 0).toLocaleString("en-US", {
    maximumFractionDigits: 4,
  });

export default function AdminProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [variants, setVariants] = useState<ProductVariant[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [variantForm, setVariantForm] = useState(emptyVariant);
  const [editing, setEditing] = useState<string | null>(null);
  const [editingVariant, setEditingVariant] = useState<string | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingVariant, setSavingVariant] = useState(false);
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState("");

  const loadProducts = useCallback(async () => {
    setLoading(true);

    const [productResult, variantResult] = await Promise.all([
      supabase.from("products").select("*").order("created_at", {
        ascending: false,
      }),
      supabase.from("product_variants").select("*").order("sort_order"),
    ]);

    if (productResult.error) {
      setMessage(productResult.error.message);
    } else {
      setProducts((productResult.data || []) as Product[]);
    }

    if (variantResult.error) {
      setMessage(variantResult.error.message);
    } else {
      setVariants((variantResult.data || []) as ProductVariant[]);
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    const refreshFromRealtime = () => { void loadProducts(); };
    window.addEventListener("pyinsara:data-changed", refreshFromRealtime);
    return () => window.removeEventListener("pyinsara:data-changed", refreshFromRealtime);
  }, [loadProducts]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  function resetForm() {
    setForm(emptyForm);
    setEditing(null);
    setImageFile(null);
    setImagePreview("");
  }

  function handleImageChange(file: File | null) {
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setMessage("ပုံဖိုင်ကိုသာ ရွေးချယ်ပါ။");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setMessage("ပုံဖိုင်အရွယ်အစား 5MB ထက် မကြီးရပါ။");
      return;
    }

    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
    setMessage("");
  }

  function resetVariantForm() {
    setVariantForm(emptyVariant);
    setEditingVariant(null);
  }

  function editProduct(p: Product) {
    setEditing(p.id);
    setSelectedProduct(p.id);
    setImageFile(null);
    setImagePreview(p.image_url || "");
    setForm({
      name_my: p.name_my || "",
      description_my: p.description_my || "",
      sku: p.sku || "",
      barcode: p.barcode || "",
      price_mmk: String(p.price_mmk ?? 0),
      cost_price_mmk: String(p.cost_price_mmk ?? 0),
      stock_qty: String(p.stock_qty ?? 0),
      unit_label: p.unit_label || "ပိဿာ",
      base_unit_label: p.base_unit_label || p.unit_label || "ပိဿာ",
      image_url: p.image_url || "",
      allow_custom_quantity: Boolean(p.allow_custom_quantity),
      custom_min_qty: String(p.custom_min_qty ?? 10.1),
      custom_max_qty: String(p.custom_max_qty ?? 10000),
      custom_step_qty: String(p.custom_step_qty ?? 0.1),
    });

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function saveProduct(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (!form.name_my.trim()) {
      setMessage("ကုန်ပစ္စည်းအမည် ဖြည့်ပါ။");
      return;
    }

    const numericValues = [
      form.price_mmk,
      form.cost_price_mmk,
      form.stock_qty,
      form.custom_min_qty,
      form.custom_max_qty,
      form.custom_step_qty,
    ].map(Number);

    if (
      numericValues.some((v) => !Number.isFinite(v) || v < 0) ||
      (form.allow_custom_quantity &&
        (Number(form.custom_min_qty) <= 0 ||
          Number(form.custom_max_qty) < Number(form.custom_min_qty) ||
          Number(form.custom_step_qty) <= 0))
    ) {
      setMessage("ဈေးနှုန်း၊ Stock နှင့် စိတ်ကြိုက်ပမာဏ တန်ဖိုးများ စစ်ဆေးပါ။");
      return;
    }

    if (!form.base_unit_label.trim()) {
      setMessage("Stock အခြေခံယူနစ် ဖြည့်ပါ။");
      return;
    }

    setSaving(true);
    setMessage("");

    let uploadedImageUrl = form.image_url.trim() || null;

    if (imageFile) {
      const extension = imageFile.name.split(".").pop()?.toLowerCase() || "jpg";
      const filePath = `${Date.now()}-${crypto.randomUUID()}.${extension}`;

      const { error: uploadError } = await supabase.storage
        .from("product-images")
        .upload(filePath, imageFile, {
          cacheControl: "3600",
          upsert: false,
          contentType: imageFile.type,
        });

      if (uploadError) {
        setMessage("ပုံ Upload မအောင်မြင်ပါ။ " + uploadError.message);
        setSaving(false);
        return;
      }

      uploadedImageUrl = supabase.storage
        .from("product-images")
        .getPublicUrl(filePath).data.publicUrl;
    }

    const payload: Record<string, unknown> = {
      name_my: form.name_my.trim(),
      description_my: form.description_my.trim() || null,
      sku: form.sku.trim() || null,
      barcode: form.barcode.trim() || null,
      price_mmk: Number(form.price_mmk),
      cost_price_mmk: Number(form.cost_price_mmk),
      stock_qty: Number(form.stock_qty),
      unit_label: form.unit_label.trim() || form.base_unit_label.trim(),
      base_unit_label: form.base_unit_label.trim(),
      image_url: uploadedImageUrl,
      allow_custom_quantity: form.allow_custom_quantity,
      custom_min_qty: Number(form.custom_min_qty),
      custom_max_qty: Number(form.custom_max_qty),
      custom_step_qty: Number(form.custom_step_qty),
    };

    let result = editing
      ? await supabase.from("products").update(payload).eq("id", editing).select("id").maybeSingle()
      : await supabase.from("products").insert(payload).select("id").single();
    if (result.error && /barcode/i.test(result.error.message)) {
      const { barcode: _barcode, ...rest } = payload;
      result = editing
        ? await supabase.from("products").update(rest).eq("id", editing).select("id").maybeSingle()
        : await supabase.from("products").insert(rest).select("id").single();
    }

    if (result.error) {
      setMessage(result.error.message);
    } else {
      if (!editing && result.data?.id) {
        setSelectedProduct(result.data.id);
      }
      setMessage(
        editing
          ? "ကုန်ပစ္စည်း ပြင်ဆင်ပြီးပါပြီ။"
          : "ကုန်ပစ္စည်းအသစ် ထည့်ပြီးပါပြီ။ Variant များ ဆက်ထည့်နိုင်ပါပြီ။"
      );
      resetForm();
      await loadProducts();
    }

    setSaving(false);
  }

  function editVariant(v: ProductVariant) {
    setSelectedProduct(v.product_id);
    setEditingVariant(v.id);
    setVariantForm({
      name_my: v.name_my || "",
      unit_label: v.unit_label || "",
      conversion_qty: String(v.conversion_qty ?? 0),
      price_mmk: String(v.price_mmk ?? 0),
      cost_price_mmk: String(v.cost_price_mmk ?? 0),
      is_custom: Boolean(v.is_custom),
      is_active: Boolean(v.is_active),
    });
  }

  async function saveVariant(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (!selectedProduct) {
      setMessage("အရင်ဆုံး ကုန်ပစ္စည်းတစ်ခု ရွေးပါ။");
      return;
    }

    const conversion = Number(variantForm.conversion_qty);
    const price = Number(variantForm.price_mmk);
    const cost = Number(variantForm.cost_price_mmk);

    if (
      !variantForm.name_my.trim() ||
      !variantForm.unit_label.trim() ||
      !Number.isFinite(conversion) ||
      conversion <= 0 ||
      !Number.isFinite(price) ||
      price < 0 ||
      !Number.isFinite(cost) ||
      cost < 0
    ) {
      setMessage("Variant အမည်၊ ပမာဏနှင့် ဈေးနှုန်းများ မှန်ကန်စွာ ဖြည့်ပါ။");
      return;
    }

    setSavingVariant(true);
    setMessage("");

    const payload = {
      product_id: selectedProduct,
      name_my: variantForm.name_my.trim(),
      unit_label: variantForm.unit_label.trim(),
      conversion_qty: conversion,
      price_mmk: price,
      cost_price_mmk: cost,
      is_custom: variantForm.is_custom,
      is_active: variantForm.is_active,
    };

    const result = editingVariant
      ? await supabase
          .from("product_variants")
          .update(payload)
          .eq("id", editingVariant)
      : await supabase.from("product_variants").insert(payload);

    if (result.error) {
      setMessage(result.error.message);
    } else {
      setMessage(
        editingVariant
          ? "Variant ပြင်ဆင်ပြီးပါပြီ။"
          : "Variant အသစ် ထည့်ပြီးပါပြီ။"
      );
      resetVariantForm();
      await loadProducts();
    }

    setSavingVariant(false);
  }

  async function toggleVariant(v: ProductVariant) {
    const { error } = await supabase
      .from("product_variants")
      .update({ is_active: !v.is_active })
      .eq("id", v.id);

    if (error) {
      setMessage(error.message);
    } else {
      setVariants((old) =>
        old.map((item) =>
          item.id === v.id ? { ...item, is_active: !v.is_active } : item
        )
      );
      setMessage(v.is_active ? "Variant ပိတ်ပြီးပါပြီ။" : "Variant ဖွင့်ပြီးပါပြီ။");
    }
  }

  async function toggleActive(p: Product) {
    const { error } = await supabase
      .from("products")
      .update({ is_active: !p.is_active })
      .eq("id", p.id);

    if (error) {
      setMessage(error.message);
    } else {
      setProducts((old) =>
        old.map((item) =>
          item.id === p.id ? { ...item, is_active: !p.is_active } : item
        )
      );
      setMessage(p.is_active ? "ရောင်းချမှု ပိတ်ပြီးပါပြီ။" : "ရောင်းချမှု ဖွင့်ပြီးပါပြီ။");
    }
  }

  const filtered = products.filter((p) =>
    `${p.name_my} ${p.sku || ""}`.toLowerCase().includes(search.toLowerCase())
  );

  const selected = products.find((p) => p.id === selectedProduct) || null;
  const selectedVariants = variants.filter(
    (v) => v.product_id === selectedProduct
  );

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-4 text-[#302326]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#791E30]">
            ကုန်ပစ္စည်း စီမံခန့်ခွဲမှု
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            အလေးချိန်နှင့် အရေအတွက် Stock နှစ်မျိုးလုံး စီမံနိုင်သည်။
          </p>
        </div>
        <a href="/admin" className="rounded-lg border border-[#B99558] px-4 py-2 text-sm">
          Admin Dashboard
        </a>
      </div>

      {message && (
        <div className="rounded-lg border border-[#B99558] bg-[#F7F1E8] p-3 text-sm">
          {message}
        </div>
      )}

      <section className="rounded-xl border bg-white p-4 shadow-sm">
        <h2 className="mb-4 text-lg font-bold text-[#791E30]">
          {editing ? "ကုန်ပစ္စည်း ပြင်ဆင်ရန်" : "ကုန်ပစ္စည်းအသစ် ထည့်ရန်"}
        </h2>

        <form onSubmit={saveProduct} className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1 text-sm">
            <span>ကုန်ပစ္စည်းအမည် *</span>
            <input required value={form.name_my}
              onChange={(e) => setForm({ ...form, name_my: e.target.value })}
              className="w-full rounded-lg border p-3" />
          </label>

          <label className="space-y-1 text-sm">
            <span>SKU / ကုဒ်</span>
            <input value={form.sku}
              onChange={(e) => setForm({ ...form, sku: e.target.value })}
              className="w-full rounded-lg border p-3" />
          </label>

          <label className="space-y-1 text-sm sm:col-span-2">
            <span>ဖော်ပြချက်</span>
            <textarea value={form.description_my}
              onChange={(e) => setForm({ ...form, description_my: e.target.value })}
              className="w-full rounded-lg border p-3" rows={2} />
          </label>

          <label className="space-y-1 text-sm">
            <span>Stock အခြေခံယူနစ် *</span>
            <input required value={form.base_unit_label}
              onChange={(e) => setForm({ ...form, base_unit_label: e.target.value })}
              className="w-full rounded-lg border p-3"
              placeholder="ပိဿာ / ကျပ်သား / ဘူး / ပုလင်း / ထုပ် / ခု" />
          </label>

          <label className="space-y-1 text-sm">
            <span>ပြသမည့် ယူနစ်</span>
            <input value={form.unit_label}
              onChange={(e) => setForm({ ...form, unit_label: e.target.value })}
              className="w-full rounded-lg border p-3" />
          </label>

          <label className="space-y-1 text-sm">
            <span>အခြေခံရောင်းဈေး (ကျပ်)</span>
            <input type="number" min="0" step="any" value={form.price_mmk}
              onChange={(e) => setForm({ ...form, price_mmk: e.target.value })}
              className="w-full rounded-lg border p-3" />
          </label>

          <label className="space-y-1 text-sm">
            <span>အခြေခံအရင်းဈေး (ကျပ်)</span>
            <input type="number" min="0" step="any" value={form.cost_price_mmk}
              onChange={(e) => setForm({ ...form, cost_price_mmk: e.target.value })}
              className="w-full rounded-lg border p-3" />
          </label>

          <label className="space-y-1 text-sm">
            <span>လက်ကျန် Stock ({form.base_unit_label || "ယူနစ်"})</span>
            <input type="number" min="0" step="any" value={form.stock_qty}
              onChange={(e) => setForm({ ...form, stock_qty: e.target.value })}
              className="w-full rounded-lg border p-3" />
          </label>

          <div className="space-y-3 rounded-lg border border-[#B99558] p-3 sm:col-span-2">
            <label className="block space-y-2 text-sm">
              <span className="font-semibold">ကုန်ပစ္စည်းပုံ ရွေးချယ်ရန်</span>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => handleImageChange(e.target.files?.[0] || null)}
                className="block w-full rounded-lg border bg-white p-3"
              />
              <span className="text-xs text-gray-500">
                ဖုန်း Gallery ထဲမှ ပုံရွေးနိုင်သည်။ အများဆုံး 5MB။
              </span>
            </label>

            {imagePreview && (
              <div className="space-y-2">
                <p className="text-sm font-semibold text-[#791E30]">
                  ပုံအကြိုကြည့်ရန်
                </p>
                <img
                  src={imagePreview}
                  alt="ကုန်ပစ္စည်းပုံ အကြိုကြည့်ရန်"
                  className="h-40 w-40 rounded-xl border object-cover"
                />
                <button
                  type="button"
                  onClick={() => {
                    setImageFile(null);
                    setImagePreview("");
                    setForm({ ...form, image_url: "" });
                  }}
                  className="rounded-lg border px-3 py-2 text-xs"
                >
                  ပုံဖယ်ရှားရန်
                </button>
              </div>
            )}

            <label className="block space-y-1 text-sm">
              <span>သို့မဟုတ် ပုံ URL ထည့်ရန်</span>
              <input
                value={form.image_url}
                onChange={(e) => {
                  setForm({ ...form, image_url: e.target.value });
                  if (!imageFile) setImagePreview(e.target.value);
                }}
                className="w-full rounded-lg border p-3"
                placeholder="https://..."
              />
            </label>
          </div>

          <div className="rounded-lg bg-[#F7F1E8] p-3 sm:col-span-2">
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" checked={form.allow_custom_quantity}
                onChange={(e) => setForm({
                  ...form, allow_custom_quantity: e.target.checked,
                })} />
              စိတ်ကြိုက် အလေးချိန် / ပမာဏ ဝယ်ယူခွင့်ပြုမည်
            </label>

            {form.allow_custom_quantity && (
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <label className="space-y-1 text-sm">
                  <span>အနည်းဆုံး</span>
                  <input type="number" min="0.001" step="any"
                    value={form.custom_min_qty}
                    onChange={(e) => setForm({ ...form, custom_min_qty: e.target.value })}
                    className="w-full rounded-lg border p-2" />
                </label>
                <label className="space-y-1 text-sm">
                  <span>အများဆုံး</span>
                  <input type="number" min="0.001" step="any"
                    value={form.custom_max_qty}
                    onChange={(e) => setForm({ ...form, custom_max_qty: e.target.value })}
                    className="w-full rounded-lg border p-2" />
                </label>
                <label className="space-y-1 text-sm">
                  <span>တိုးမည့် အဆင့်</span>
                  <input type="number" min="0.001" step="any"
                    value={form.custom_step_qty}
                    onChange={(e) => setForm({ ...form, custom_step_qty: e.target.value })}
                    className="w-full rounded-lg border p-2" />
                </label>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <button type="submit" disabled={saving}
              className="rounded-lg bg-[#791E30] px-5 py-3 font-semibold text-white disabled:opacity-50">
              {saving ? "သိမ်းဆည်းနေသည်..." : editing ? "ပြင်ဆင်သိမ်းမည်" : "ကုန်ပစ္စည်းထည့်မည်"}
            </button>
            {editing && (
              <button type="button" onClick={resetForm}
                className="rounded-lg border px-5 py-3">မလုပ်တော့ပါ</button>
            )}
          </div>
        </form>
      </section>

      {selected && (
        <section className="space-y-4 rounded-xl border border-[#B99558] bg-white p-4 shadow-sm">
          <div>
            <h2 className="text-lg font-bold text-[#791E30]">
              {selected.name_my} — Variant စီမံရန်
            </h2>
            <p className="mt-1 text-sm text-gray-600">
              Stock အခြေခံယူနစ်မှာ {selected.base_unit_label || selected.unit_label} ဖြစ်သည်။
              Variant တစ်ခုရောင်းတိုင်း အဲဒီယူနစ်အလိုက် Stock လျှော့မည်။
            </p>
          </div>

          <form onSubmit={saveVariant} className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-sm">
              <span>Variant အမည် *</span>
              <input required value={variantForm.name_my}
                onChange={(e) => setVariantForm({ ...variantForm, name_my: e.target.value })}
                className="w-full rounded-lg border p-3" placeholder="ဥပမာ - ၅ ကျပ်သား / ၁ ဘူး" />
            </label>

            <label className="space-y-1 text-sm">
              <span>ရောင်းမည့် ယူနစ် *</span>
              <input required value={variantForm.unit_label}
                onChange={(e) => setVariantForm({ ...variantForm, unit_label: e.target.value })}
                className="w-full rounded-lg border p-3" placeholder="ကျပ်သား / ဘူး / ပုလင်း" />
            </label>

            <label className="space-y-1 text-sm">
              <span>တစ်ခုရောင်းလျှင် Stock လျှော့မည့် ပမာဏ ({selected.base_unit_label || selected.unit_label})</span>
              <input required type="number" min="0.000001" step="any"
                value={variantForm.conversion_qty}
                onChange={(e) => setVariantForm({ ...variantForm, conversion_qty: e.target.value })}
                className="w-full rounded-lg border p-3" placeholder="ဥပမာ - 0.3125" />
            </label>

            <div className="rounded-lg bg-[#F7F1E8] p-3 text-xs text-gray-700">
              ဥပမာ - Stock အခြေခံယူနစ် ပိဿာဖြစ်ပြီး ၅ ကျပ်သား Variant ဆိုလျှင်
              0.3125 ပိဿာ ထည့်ပါ။ ဘူး၊ ပုလင်း၊ ထုပ်တို့အတွက်လည်း
              တစ်ခုလျှင် လျှော့မည့် အခြေခံယူနစ်ပမာဏကို ထည့်ပါ။
            </div>

            <label className="space-y-1 text-sm">
              <span>Variant ရောင်းဈေး (ကျပ်)</span>
              <input type="number" min="0" step="any" value={variantForm.price_mmk}
                onChange={(e) => setVariantForm({ ...variantForm, price_mmk: e.target.value })}
                className="w-full rounded-lg border p-3" />
            </label>

            <label className="space-y-1 text-sm">
              <span>Variant အရင်းဈေး (ကျပ်)</span>
              <input type="number" min="0" step="any" value={variantForm.cost_price_mmk}
                onChange={(e) => setVariantForm({ ...variantForm, cost_price_mmk: e.target.value })}
                className="w-full rounded-lg border p-3" />
            </label>

            <div className="flex flex-wrap gap-5 text-sm sm:col-span-2">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={variantForm.is_custom}
                  onChange={(e) => setVariantForm({ ...variantForm, is_custom: e.target.checked })} />
                စိတ်ကြိုက်ပမာဏ Variant
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={variantForm.is_active}
                  onChange={(e) => setVariantForm({ ...variantForm, is_active: e.target.checked })} />
                ရောင်းချမည်
              </label>
            </div>

            <div className="flex flex-wrap gap-2 sm:col-span-2">
              <button type="submit" disabled={savingVariant}
                className="rounded-lg bg-[#791E30] px-5 py-3 font-semibold text-white disabled:opacity-50">
                {savingVariant ? "သိမ်းဆည်းနေသည်..." : editingVariant ? "Variant ပြင်ဆင်သိမ်းမည်" : "Variant ထည့်မည်"}
              </button>
              {editingVariant && (
                <button type="button" onClick={resetVariantForm}
                  className="rounded-lg border px-5 py-3">မလုပ်တော့ပါ</button>
              )}
            </div>
          </form>
        </section>
      )}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-[#791E30]">
            ကုန်ပစ္စည်းစာရင်း ({products.length})
          </h2>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ကုန်ပစ္စည်း ရှာရန်..."
            className="w-full rounded-lg border bg-white p-3 sm:w-72"
          />
        </div>

        {loading ? (
          <OwlLoader className="!min-h-[150px]" />
        ) : filtered.length === 0 ? (
          <p className="rounded-lg bg-white p-6 text-center text-gray-500">
            ကုန်ပစ္စည်း မတွေ့ပါ။
          </p>
        ) : (
          <div className="grid gap-3">
            {filtered.map((p) => {
              const count = variants.filter(
                (v) => v.product_id === p.id
              ).length;

              return (
                <article
                  key={p.id}
                  className="rounded-xl border bg-white p-4 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="font-bold text-[#791E30]">
                        {p.name_my}
                      </h3>
                      {p.sku && (
                        <p className="text-xs text-gray-500">
                          SKU: {p.sku}
                        </p>
                      )}
                      <p className="mt-2 text-sm">
                        ရောင်းဈေး - {money(p.price_mmk)}
                      </p>
                      <p className="text-sm">
                        အရင်းဈေး - {money(p.cost_price_mmk)}
                      </p>
                      <p className="mt-1 text-sm font-semibold">
                        လက်ကျန် Stock - {quantity(p.stock_qty)}{" "}
                        {p.base_unit_label || p.unit_label}
                      </p>
                      <p className="text-xs text-gray-500">
                        Variant {count} မျိုး
                      </p>
                    </div>

                    <span
                      className={`rounded-full px-3 py-1 text-xs ${
                        p.is_active
                          ? "bg-green-100 text-green-700"
                          : "bg-gray-100 text-gray-600"
                      }`}
                    >
                      {p.is_active ? "ရောင်းချနေသည်" : "ပိတ်ထားသည်"}
                    </span>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => editProduct(p)}
                      className="rounded-lg border border-[#B99558] px-3 py-2 text-sm"
                    >
                      ပြင်ဆင်ရန်
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedProduct(p.id);
                        resetVariantForm();
                      }}
                      className="rounded-lg bg-[#791E30] px-3 py-2 text-sm text-white"
                    >
                      Variant စီမံရန်
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleActive(p)}
                      className="rounded-lg border px-3 py-2 text-sm"
                    >
                      {p.is_active ? "ရောင်းချမှု ပိတ်ရန်" : "ရောင်းချမှု ဖွင့်ရန်"}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {selected && (
        <section className="space-y-3 rounded-xl border bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold text-[#791E30]">
              {selected.name_my} — Variant စာရင်း
            </h2>
            <button
              type="button"
              onClick={() => {
                setSelectedProduct(null);
                resetVariantForm();
              }}
              className="rounded-lg border px-3 py-2 text-sm"
            >
              ပိတ်ရန်
            </button>
          </div>

          {selectedVariants.length === 0 ? (
            <p className="text-sm text-gray-500">
              Variant မထည့်ရသေးပါ။
            </p>
          ) : (
            <div className="space-y-2">
              {selectedVariants.map((v) => (
                <div
                  key={v.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"
                >
                  <div>
                    <p className="font-semibold">{v.name_my}</p>
                    <p className="text-sm text-gray-600">
                      ရောင်းဈေး - {money(v.price_mmk)}
                    </p>
                    <p className="text-sm text-gray-600">
                      အရင်းဈေး - {money(v.cost_price_mmk)}
                    </p>
                    <p className="text-xs text-gray-500">
                      တစ်ခုရောင်းလျှင် Stock လျှော့မည့်ပမာဏ -{" "}
                      {quantity(v.conversion_qty)}{" "}
                      {selected.base_unit_label || selected.unit_label}
                    </p>
                    <p className="text-xs">
                      {v.is_active ? "ရောင်းချနေသည်" : "ပိတ်ထားသည်"}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => editVariant(v)}
                      className="rounded-lg border px-3 py-2 text-sm"
                    >
                      ပြင်ဆင်ရန်
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleVariant(v)}
                      className="rounded-lg border px-3 py-2 text-sm"
                    >
                      {v.is_active ? "ပိတ်ရန်" : "ဖွင့်ရန်"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </main>
  );
}
