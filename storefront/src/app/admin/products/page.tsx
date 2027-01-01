"use client";

import OwlLoader from "@/components/owl-loader";
import { useCallback, useEffect, useRef, useState } from "react";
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

const LOW_STOCK = 5;

type RestockProposal = {
  key: string;
  productId: string;
  variantId: string;
  qty: string;
  mode: "add" | "set";
  unitNote: string;
};

const MY_DIGITS = "၀၁၂၃၄၅၆၇၈၉";
function normalizeDigits(s: string) {
  return s.replace(/[၀-၉]/g, (d) => String(MY_DIGITS.indexOf(d)));
}

const ONES: [string, number][] = [
  ["တစ်", 1], ["နှစ်", 2], ["သုံး", 3], ["လေး", 4], ["ငါး", 5],
  ["ခြောက်", 6], ["ခုနစ်", 7], ["ရှစ်", 8], ["ကိုး", 9],
];
const NUM_WORDS: [string, number][] = (() => {
  const words: [string, number][] = [
    ["တစ်သောင်း", 10000], ["တစ်ထောင်", 1000], ["တစ်ရာ", 100],
    ["တစ်ဝက်", 0.5], ["ဝက်", 0.5], ["ခွန်", 7], ["ဆယ်", 10],
    ...ONES,
  ];
  for (const [w, v] of ONES) {
    if (v !== 1) {
      words.push([`${w}ထောင်`, v * 1000]);
      words.push([`${w}ရာ`, v * 100]);
    }
    words.push([`${w}ဆယ်`, v * 10]);
    for (const [ow, ov] of ONES) {
      words.push([`${w}ဆယ့်${ow}`, v * 10 + ov]);
      words.push([`${w}ဆယ်${ow}`, v * 10 + ov]);
    }
  }
  return words.sort((a, b) => b[0].length - a[0].length);
})();

function parseQtyNear(text: string): number {
  const digits = normalizeDigits(text).match(/\d+(?:\.\d+)?/);
  if (digits) {
    const value = Number(digits[0]);
    return text.includes("ခွဲ") && Number.isInteger(value) ? value + 0.5 : value;
  }
  for (const [word, value] of NUM_WORDS) {
    if (text.includes(word)) {
      return text.includes("ခွဲ") && Number.isInteger(value) ? value + 0.5 : value;
    }
  }
  return 1;
}

const RESTOCK_UNITS = [
  "ကျပ်သား", "ပိဿာ", "ပြည်", "ကီလို", "ဂရမ်", "လီတာ",
  "ဘူး", "ပုလင်း", "ထုပ်", "အိတ်", "လုံး", "ခု", "ချောင်း", "ဗူး",
];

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
  const [restockOpen, setRestockOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceText, setVoiceText] = useState("");
  const [manualText, setManualText] = useState("");
  const [proposals, setProposals] = useState<RestockProposal[]>([]);
  const [restocking, setRestocking] = useState(false);
  const restockPanelRef = useRef<HTMLElement | null>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  useEffect(() => () => { recognitionRef.current?.stop(); }, []);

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

  function variantsFor(productId: string) {
    return variants.filter((v) => v.product_id === productId);
  }

  function proposalBaseQty(proposal: RestockProposal) {
    const qty = Number(normalizeDigits(proposal.qty));
    if (!Number.isFinite(qty)) return NaN;
    const variant = variants.find((v) => v.id === proposal.variantId);
    return qty * (variant ? Number(variant.conversion_qty || 0) : 1);
  }

  function parseRestockText(text: string): RestockProposal[] {
    const clauses = text
      .split(/[,၊]|နှင့်|ပြီး|နဲ့/)
      .map((c) => c.trim())
      .filter(Boolean);
    const found: RestockProposal[] = [];
    for (const clause of clauses.length ? clauses : [text]) {
      const compact = clause.replace(/\s+/g, "");
      let best: Product | null = null;
      let bestScore = 0;
      for (const p of products) {
        const name = p.name_my.replace(/\s+/g, "");
        let score = 0;
        if (name && compact.includes(name)) score = name.length * 2;
        else {
          for (const token of p.name_my.split(/\s+/)) {
            if (token.length > 1 && clause.includes(token)) score += token.length;
          }
        }
        if ((p.sku && compact.includes(p.sku)) || (p.barcode && compact.includes(p.barcode))) {
          score = Math.max(score, 100);
        }
        if (score > bestScore) { bestScore = score; best = p; }
      }
      if (!best || bestScore < 2) continue;
      const product: Product = best;
      const spokenVariant = variantsFor(product.id)
        .filter((v) => clause.includes(v.unit_label) || clause.includes(v.name_my))
        .sort((a, b) => b.unit_label.length - a.unit_label.length)[0];
      const unitNote = RESTOCK_UNITS.find((u) => clause.includes(u)) || "";
      // ပစ္စည်း/Variant အမည်ထဲက ကိန်းကို ပမာဏလို့ မမှားအောင် ဖယ်ပြီးမှ ဖတ်သည်
      let qtyText = clause.split(product.name_my).join(" ");
      if (spokenVariant) qtyText = qtyText.split(spokenVariant.name_my).join(" ");
      for (const token of product.name_my.split(/\s+/)) {
        if (token.length > 1) qtyText = qtyText.split(token).join(" ");
      }
      const qty = parseQtyNear(qtyText);
      const existing = found.find(
        (f) => f.productId === product.id && f.variantId === (spokenVariant?.id || "")
      );
      if (existing) {
        existing.qty = String(Number(existing.qty || 0) + qty);
      } else {
        found.push({
          key: `${product.id}-${spokenVariant?.id || "base"}-${found.length}`,
          productId: product.id,
          variantId: spokenVariant?.id || "",
          qty: String(qty),
          mode: "add",
          unitNote,
        });
      }
    }
    return found;
  }

  function addProposals(incoming: RestockProposal[]) {
    if (!incoming.length) {
      setMessage("ပစ္စည်း မတွေ့ပါ။ အမည်ကို ရှင်းရှင်းပြောပါ သို့မဟုတ် စာရိုက်ထည့်ပါ။");
      return;
    }
    setMessage("");
    setProposals((old) => {
      const next = [...old];
      for (const item of incoming) {
        const existing = next.find(
          (f) => f.productId === item.productId && f.variantId === item.variantId && f.mode === "add"
        );
        if (existing && existing.qty) {
          existing.qty = String(Number(existing.qty) + Number(item.qty || 0));
        } else if (!existing) {
          next.push(item);
        } else {
          existing.qty = item.qty;
          existing.unitNote = item.unitNote;
        }
      }
      return next;
    });
  }

  function scrollToRestock() {
    window.setTimeout(() => {
      restockPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
  }

  function openRestock(product?: Product) {
    setRestockOpen(true);
    if (product) {
      setProposals((old) =>
        old.some((f) => f.productId === product.id)
          ? old
          : [...old, {
              key: `${product.id}-manual-${Date.now()}`,
              productId: product.id,
              variantId: "",
              qty: "",
              mode: "add" as const,
              unitNote: "",
            }]
      );
    }
    scrollToRestock();
  }

  function startVoiceRestock() {
    setRestockOpen(true);
    scrollToRestock();
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const Rec = (window as unknown as { SpeechRecognition?: new () => Record<string, unknown>; webkitSpeechRecognition?: new () => Record<string, unknown> }).SpeechRecognition
      || (window as unknown as { webkitSpeechRecognition?: new () => Record<string, unknown> }).webkitSpeechRecognition;
    if (!Rec) {
      setVoiceText("ဤဖုန်း/browser တွင် အသံဖြင့် ပြန်ဖြည့်ခြင်း မရပါ။ အောက်တွင် စာရိုက်ထည့်ပါ။");
      return;
    }
    const rec = new Rec() as {
      lang: string; interimResults: boolean; start: () => void; stop: () => void;
      onresult: ((e: { results: { [i: number]: { [j: number]: { transcript: string } } } }) => void) | null;
      onerror: (() => void) | null; onend: (() => void) | null;
    };
    recognitionRef.current = rec;
    rec.lang = "my-MM";
    rec.interimResults = false;
    setListening(true);
    setVoiceText("နားထောင်နေသည်... ပစ္စည်းအမည်နှင့် ပမာဏ ပြောပါ။ ဥပမာ - ဆန် ၂ ပြည်၊ ဆီ ၁ ပိဿာ");
    rec.onresult = (e) => {
      const transcript = e.results[0][0].transcript;
      setVoiceText(transcript);
      addProposals(parseRestockText(transcript));
    };
    rec.onerror = () => {
      setListening(false);
      setMessage("အသံ မကြားရပါ။ ပြန်ကြိုးစားပါ သို့မဟုတ် စာရိုက်ထည့်ပါ။");
    };
    rec.onend = () => setListening(false);
    try { rec.start(); } catch { setListening(false); }
  }

  async function confirmRestock() {
    if (!proposals.length || restocking) return;
    for (const proposal of proposals) {
      const baseQty = proposalBaseQty(proposal);
      const product = products.find((p) => p.id === proposal.productId);
      if (!product || !Number.isFinite(baseQty) || baseQty < 0 ||
          (proposal.mode === "add" && baseQty <= 0)) {
        setMessage("ပြန်ဖြည့်မည့် ပမာဏကို မှန်ကန်စွာ ဖြည့်ပါ။");
        return;
      }
    }

    setRestocking(true);
    setMessage("");

    // Admin စစ်ဆေးခြင်း — POS နည်းတူ is_admin() အရင်၊ admin_users fallback
    let isAdmin = false;
    const { data: rpcAdmin } = await supabase.rpc("is_admin");
    if (rpcAdmin === true) isAdmin = true;
    if (!isAdmin) {
      const { data: userData } = await supabase.auth.getUser();
      if (userData.user) {
        const { data: row } = await supabase
          .from("admin_users").select("user_id")
          .eq("user_id", userData.user.id).maybeSingle();
        isAdmin = Boolean(row);
      }
    }
    if (!isAdmin) {
      setMessage("Admin ခွင့်ပြုချက် မရှိပါ။");
      setRestocking(false);
      return;
    }

    // လက်ကျန်အသစ်ကို ပြန်ယူပြီးမှ တွက်သည် (stale stock မဖြစ်အောင်)
    const ids = [...new Set(proposals.map((p) => p.productId))];
    const { data: freshRows } = await supabase
      .from("products").select("id,stock_qty").in("id", ids);
    const freshStock = new Map<string, number>(
      ((freshRows || []) as { id: string; stock_qty: number }[])
        .map((r) => [r.id, Number(r.stock_qty || 0)])
    );

    const done: string[] = [];
    const failed: RestockProposal[] = [];
    // တူညီသော ပစ္စည်းအတွက် အစဉ်လိုက် update လုပ်ပြီး လက်ကျန်ကို ဆက်တွက်သည်
    const running = new Map(freshStock);
    for (const proposal of proposals) {
      const product = products.find((p) => p.id === proposal.productId);
      if (!product) { failed.push(proposal); continue; }
      const baseQty = proposalBaseQty(proposal);
      const current = running.get(product.id) ?? Number(product.stock_qty || 0);
      const newStock = proposal.mode === "add" ? current + baseQty : baseQty;
      const { error } = await supabase
        .from("products").update({ stock_qty: newStock }).eq("id", product.id);
      if (error) {
        failed.push(proposal);
      } else {
        running.set(product.id, newStock);
        const unit = product.base_unit_label || product.unit_label;
        done.push(proposal.mode === "add"
          ? `${product.name_my} +${quantity(baseQty)} ${unit} (လက်ကျန် ${quantity(newStock)} ${unit})`
          : `${product.name_my} လက်ကျန် ${quantity(newStock)} ${unit} ထား`);
      }
    }

    setProposals(failed);
    if (done.length) {
      setVoiceText("");
      setManualText("");
      setMessage(`✅ ပြန်ဖြည့်ပြီးပါပြီ - ${done.join("၊ ")}`);
      await loadProducts();
    }
    if (failed.length) {
      setMessage(`အချို့ မအောင်မြင်ပါ။ ပြန်ကြိုးစားပါ။${done.length ? ` အောင်မြင်ပြီး - ${done.join("၊ ")}` : ""}`);
    }
    setRestocking(false);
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
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={startVoiceRestock}
            className={`rounded-full px-4 py-2 text-sm font-bold text-white shadow-sm ${listening ? "animate-pulse bg-red-600" : "bg-[#791E30]"}`}
          >
            🎙️ အသံနဲ့ ပြန်ဖြည့်ရန်
          </button>
          <a href="/admin" className="rounded-lg border border-[#B99558] px-4 py-2 text-sm">
            Admin Dashboard
          </a>
        </div>
      </div>

      {message && (
        <div className="rounded-lg border border-[#B99558] bg-[#F7F1E8] p-3 text-sm">
          {message}
        </div>
      )}

      {restockOpen && (
        <section
          ref={restockPanelRef}
          className="space-y-3 rounded-xl border border-[#B99558] bg-[#541522] p-4 text-white shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold text-[#E2C17D]">🎙️ အသံနဲ့ ပစ္စည်းပြန်ဖြည့်ရန်</h2>
            <button
              type="button"
              onClick={() => { recognitionRef.current?.stop(); setListening(false); setRestockOpen(false); }}
              className="rounded-full border border-white/40 px-3 py-1 text-xs"
            >
              ပိတ်ရန်
            </button>
          </div>
          <p className="text-xs text-white/80">
            ဥပမာ - “ဆန် ၂ ပြည်၊ ဆီ ၁ ပိဿာ” လို့ ပြောပါ။ အတည်ပြုပြီးမှသာ Stock ပြောင်းမည်။
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={startVoiceRestock}
              className={`rounded-full px-4 py-2 text-sm font-bold ${listening ? "animate-pulse bg-red-600 text-white" : "bg-[#E2C17D] text-[#541522]"}`}
            >
              {listening ? "⏹ ရပ်ရန်" : "🎙️ ပြောရန်"}
            </button>
            {voiceText && <p className="min-w-0 flex-1 text-sm">🎙️ {voiceText}</p>}
          </div>
          <div className="flex gap-2">
            <input
              value={manualText}
              onChange={(e) => setManualText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addProposals(parseRestockText(manualText));
                  setManualText("");
                }
              }}
              placeholder="သို့မဟုတ် စာရိုက်ပါ - ဆန် ၂ ပြည်"
              className="min-w-0 flex-1 rounded-full border border-white/30 bg-white px-4 py-2 text-sm text-[#302326]"
            />
            <button
              type="button"
              onClick={() => { addProposals(parseRestockText(manualText)); setManualText(""); }}
              className="shrink-0 rounded-full bg-[#E2C17D] px-4 py-2 text-sm font-bold text-[#541522]"
            >
              ထည့်ရန်
            </button>
          </div>

          {proposals.map((proposal) => {
            const product = products.find((p) => p.id === proposal.productId);
            if (!product) return null;
            const productVariants = variantsFor(product.id);
            const variant = productVariants.find((v) => v.id === proposal.variantId);
            const baseUnit = product.base_unit_label || product.unit_label;
            const baseQty = proposalBaseQty(proposal);
            const validQty = Number.isFinite(baseQty) && baseQty >= 0;
            const newStock = validQty
              ? proposal.mode === "add" ? Number(product.stock_qty || 0) + baseQty : baseQty
              : NaN;
            const update = (patch: Partial<RestockProposal>) =>
              setProposals((old) => old.map((f) => f.key === proposal.key ? { ...f, ...patch } : f));
            return (
              <article key={proposal.key} className="space-y-2 rounded-xl bg-white p-3 text-[#302326]">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate font-bold text-[#791E30]">{product.name_my}</h3>
                    <p className="text-xs text-gray-600">
                      လက်ကျန် {quantity(product.stock_qty)} {baseUnit}
                      {proposal.unitNote ? ` · ပြောသောယူနစ် - ${proposal.unitNote}` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="ဖယ်ရန်"
                    onClick={() => setProposals((old) => old.filter((f) => f.key !== proposal.key))}
                    className="shrink-0 rounded-full border px-2 py-0.5 text-xs"
                  >
                    ✕
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    step="any"
                    inputMode="decimal"
                    value={proposal.qty}
                    onChange={(e) => update({ qty: e.target.value })}
                    placeholder="ပမာဏ"
                    className="w-24 rounded-lg border p-2 text-sm"
                  />
                  {productVariants.length > 0 ? (
                    <select
                      value={proposal.variantId}
                      onChange={(e) => update({ variantId: e.target.value })}
                      className="min-w-0 flex-1 rounded-lg border p-2 text-sm"
                      aria-label="Variant ရွေးရန်"
                    >
                      <option value="">{baseUnit} (အခြေခံယူနစ်)</option>
                      {productVariants.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name_my} ({v.unit_label} = {quantity(v.conversion_qty)} {baseUnit})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-sm text-gray-600">{baseUnit}</span>
                  )}
                  <div className="flex overflow-hidden rounded-full border text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => update({ mode: "add" })}
                      className={`px-3 py-2 ${proposal.mode === "add" ? "bg-[#791E30] text-white" : "bg-white"}`}
                    >
                      ထပ်ဖြည့်
                    </button>
                    <button
                      type="button"
                      onClick={() => update({ mode: "set" })}
                      className={`px-3 py-2 ${proposal.mode === "set" ? "bg-[#791E30] text-white" : "bg-white"}`}
                    >
                      စုစုပေါင်းထား
                    </button>
                  </div>
                </div>
                <p className="text-sm font-semibold">
                  {validQty ? (
                    <>
                      {proposal.mode === "add"
                        ? `+${quantity(baseQty)} ${baseUnit} ဖြည့်မည်`
                        : `စုစုပေါင်း ${quantity(baseQty)} ${baseUnit} ထားမည်`}
                      {variant && Number(proposal.qty) > 0
                        ? ` (${quantity(Number(proposal.qty))} ${variant.unit_label} × ${quantity(variant.conversion_qty)})`
                        : ""}
                      {" → လက်ကျန်အသစ် "}
                      <span className="text-[#791E30]">{quantity(newStock)} {baseUnit}</span>
                    </>
                  ) : "ပမာဏ ဖြည့်ပါ"}
                </p>
              </article>
            );
          })}

          {proposals.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={restocking}
                onClick={() => void confirmRestock()}
                className="rounded-full bg-[#E2C17D] px-5 py-2.5 text-sm font-bold text-[#541522] disabled:opacity-50"
              >
                {restocking ? "ပြန်ဖြည့်နေသည်..." : `✅ အတည်ပြု ပြန်ဖြည့်မည် (${proposals.length} မျိုး)`}
              </button>
              <button
                type="button"
                onClick={() => setProposals([])}
                className="rounded-full border border-white/40 px-4 py-2.5 text-sm"
              >
                အားလုံး ရှင်းရန်
              </button>
            </div>
          )}
        </section>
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
                        {Number(p.stock_qty) <= LOW_STOCK && (
                          <span className="ml-2 rounded-full bg-red-100 px-2 py-0.5 text-xs font-bold text-red-700">
                            ⚠️ နည်းနေပြီ
                          </span>
                        )}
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
                    {Number(p.stock_qty) <= LOW_STOCK && (
                      <button
                        type="button"
                        onClick={() => openRestock(p)}
                        className="rounded-lg bg-[#E2C17D] px-3 py-2 text-sm font-bold text-[#541522]"
                      >
                        🎙️ ပြန်ဖြည့်ရန်
                      </button>
                    )}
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
