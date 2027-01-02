"use client";

import OwlLoader from "@/components/owl-loader";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { QRCodeSVG } from "qrcode.react";
import { saveReceiptImage } from "@/lib/receipt-image";
import { isPowderProduct, POWDER_CATEGORY, productImage } from "@/lib/product-image";

type Product = {
  id: string; name_my: string; sku: string | null; barcode?: string | null;
  category_id?: string | null; price_mmk: number; stock_qty: number;
  unit_label: string; base_unit_label: string; image_url: string | null;
  is_active: boolean; allow_custom_quantity: boolean;
  custom_min_qty: number; custom_max_qty: number; custom_step_qty: number;
};
type Variant = {
  id: string; product_id: string; name_my: string; unit_label: string;
  conversion_qty: number; price_mmk: number; is_custom: boolean; is_active: boolean;
};
type CartLine = { key: string; productId: string; variantId: string | null; quantity: number };
type ReceiptItem = { name: string; variant: string; quantity: number; unit: string; price: number; lineTotal: number };
type Receipt = {
  orderNumber: string; orderId?: string; date: string; customer: string; phone: string;
  items: ReceiptItem[]; subtotal: number; discount: number; total: number;
  paymentLabel: string; tendered: number; change: number; due: number; reference: string;
};
type Hold = { id: string; name: string; at: string; cart: CartLine[]; customerName: string; phone: string };
type QueuedSale = { id: string; at: string; params: Record<string, unknown>; receipt: Receipt; grand: number; discount: number; reference: string; due: number; tendered: number; change: number };
type TodayOrder = { order_number: string; customer_name: string; total_mmk: number; payment_method: string; payment_status: string; status: string; created_at: string };
type ReturnItem = { id: string; product_id: string | null; product_name_my: string; quantity: number; unit_price_mmk: number; line_total_mmk: number };

const money = (n: number) => `${Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 2 })} ကျပ်`;
const num = (n: number) => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 3 });
const PAY_LABEL: Record<string, string> = { cash: "ငွေသား", bank_transfer: "ငွေလွှဲ", split: "ငွေသား+ငွေလွှဲ", credit: "အကြွေး", cod: "အိမ်ရောက်ငွေချေ", wallet: "ပိုက်ဆံအိတ်" };
const DRAFT_KEY = "pyinsara-pos-draft-v1";
const HOLD_KEY = "pyinsara-pos-holds-v1";
const QUEUE_KEY = "pyinsara-pos-queue-v1";
const LOW_STOCK = 5;
function isMissingColumn(error: { code?: string; message?: string } | null | undefined) {
  if (!error) return false;
  const m = (error.message || "").toLowerCase();
  return error.code === "42703" || error.code === "PGRST204" ||
    m.includes("could not find") || m.includes("schema cache") ||
    (m.includes("column") && m.includes("does not exist"));
}

function loadJSON<T>(key: string, fallback: T): T {
  try { const raw = localStorage.getItem(key); return raw ? (JSON.parse(raw) as T) : fallback; } catch { return fallback; }
}
function saveJSON(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ }
}
const MY_DIGITS = "၀၁၂၃၄၅၆၇၈၉";
function normalizeDigits(s: string) {
  return s.replace(/[၀-၉]/g, (d) => String(MY_DIGITS.indexOf(d)));
}
const NUM_WORDS: [string, number][] = [
  ["တစ်ဆယ်", 10], ["နှစ်ဆယ်", 20], ["သုံးဆယ်", 30], ["လေးဆယ်", 40], ["ငါးဆယ်", 50],
  ["တစ်ရာ", 100], ["တစ်ထောင်", 1000], ["တစ်သောင်း", 10000],
  ["တစ်", 1], ["နှစ်", 2], ["သုံး", 3], ["လေး", 4], ["ငါး", 5],
  ["ခြောက်", 6], ["ခုနစ်", 7], ["ခွန်", 7], ["ရှစ်", 8], ["ကိုး", 9], ["ဆယ်", 10], ["ဝက်", 0.5],
];
function parseQtyNear(text: string): number {
  const digits = normalizeDigits(text).match(/\d+(?:\.\d+)?/);
  if (digits) return Number(digits[0]);
  for (const [word, value] of NUM_WORDS) if (text.includes(word)) return value;
  return 1;
}

export default function AdminPOSPage() {
  const [adminState, setAdminState] = useState<"checking" | "ok" | "denied">("checking");
  const [products, setProducts] = useState<Product[]>([]);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [categories, setCategories] = useState<{ id: string; name_my: string }[]>([]);
  const [categoryId, setCategoryId] = useState("");
  const [bestSellerIds, setBestSellerIds] = useState<string[]>([]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>({});
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [search, setSearch] = useState("");
  const [customerName, setCustomerName] = useState("ဆိုင်လာဝယ်သူ");
  const [phone, setPhone] = useState("-");
  const [lookup, setLookup] = useState("");
  const [customerInfo, setCustomerInfo] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [discountType, setDiscountType] = useState<"amount" | "percent">("amount");
  const [discountValue, setDiscountValue] = useState("");
  const [tendered, setTendered] = useState("");
  const [splitCash, setSplitCash] = useState("");
  const [splitTransfer, setSplitTransfer] = useState("");
  const [reference, setReference] = useState("");
  const [creditPaid, setCreditPaid] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [savingReceiptImage, setSavingReceiptImage] = useState(false);
  const receiptQrRef = useRef<HTMLDivElement>(null);
  const [holds, setHolds] = useState<Hold[]>([]);
  const [showHolds, setShowHolds] = useState(false);
  const [queue, setQueue] = useState<QueuedSale[]>([]);
  const [priceCheckMode, setPriceCheckMode] = useState(false);
  const [priceCheck, setPriceCheck] = useState<Product | null>(null);
  const [todayOrders, setTodayOrders] = useState<TodayOrder[]>([]);
  const [showZ, setShowZ] = useState(false);
  const [showReturn, setShowReturn] = useState(false);
  const [returnOrderNo, setReturnOrderNo] = useState("");
  const [returnOrder, setReturnOrder] = useState<{ id: string; order_number: string } | null>(null);
  const [returnItems, setReturnItems] = useState<ReturnItem[]>([]);
  const [returnQty, setReturnQty] = useState<Record<string, string>>({});
  const [returnPrior, setReturnPrior] = useState<Record<string, number>>({});
  const [returnPriorLoaded, setReturnPriorLoaded] = useState(false);
  const [returnBusy, setReturnBusy] = useState(false);
  const saleGuard = useRef(false);
  const queueLock = useRef(false);
  const returnGuard = useRef(false);
  const returnIdemRef = useRef("");
  const [voiceText, setVoiceText] = useState("");
  const [voiceProposal, setVoiceProposal] = useState<{ product: Product; quantity: number }[]>([]);
  const [listening, setListening] = useState(false);
  const [scanning, setScanning] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cartRef = useRef<HTMLElement | null>(null);
  const draftLoaded = useRef(false);

  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const variantById = useMemo(() => new Map(variants.map((v) => [v.id, v])), [variants]);

  const loadProducts = useCallback(async () => {
    const baseCols = "id,name_my,sku,category_id,price_mmk,stock_qty,unit_label,base_unit_label,image_url,is_active,allow_custom_quantity,custom_min_qty,custom_max_qty,custom_step_qty";
    let p: { data: unknown; error: unknown } = await supabase.from("products").select(`${baseCols},barcode`).eq("is_active", true).order("name_my");
    if (p.error) p = await supabase.from("products").select(baseCols).eq("is_active", true).order("name_my");
    const v = await supabase.from("product_variants")
      .select("id,product_id,name_my,unit_label,conversion_qty,price_mmk,is_custom,is_active")
      .eq("is_active", true).order("sort_order");
    if (p.error) setMessage("ကုန်ပစ္စည်း စာရင်း မရပါ။ ပြန်ကြိုးစားပါ။");
    else setProducts((p.data || []) as unknown as Product[]);
    if (!v.error) setVariants((v.data || []) as Variant[]);
    setLoading(false);
  }, []);

  const loadExtras = useCallback(async () => {
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const [cats, items, orders] = await Promise.all([
      supabase.from("categories").select("id,name_my").eq("is_active", true).order("sort_order"),
      supabase.from("order_items").select("product_id,quantity").limit(1000),
      supabase.from("orders")
        .select("order_number,customer_name,total_mmk,payment_method,payment_status,status,created_at")
        .gte("created_at", start.toISOString()).order("created_at", { ascending: false }).limit(500),
    ]);
    if (!cats.error) setCategories((cats.data || []) as { id: string; name_my: string }[]);
    if (!items.error) {
      const counts = new Map<string, number>();
      for (const row of (items.data || []) as { product_id: string | null; quantity: number }[]) {
        if (row.product_id) counts.set(row.product_id, (counts.get(row.product_id) || 0) + Number(row.quantity || 0));
      }
      setBestSellerIds([...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id]) => id));
    }
    if (!orders.error) setTodayOrders((orders.data || []) as TodayOrder[]);
  }, []);

  useEffect(() => {
    (async () => {
      const { data, error } = await supabase.rpc("is_admin");
      if (!error && data === true) { setAdminState("ok"); return; }
      const { data: userData } = await supabase.auth.getUser();
      if (userData.user) {
        const { data: row } = await supabase.from("admin_users").select("user_id").eq("user_id", userData.user.id).maybeSingle();
        if (row) { setAdminState("ok"); return; }
      }
      setAdminState("denied");
    })();
  }, []);

  useEffect(() => {
    if (adminState !== "ok") return;
    void loadProducts(); void loadExtras();
    const channel = supabase.channel("pyinsara-pos-stock")
      .on("postgres_changes", { event: "*", schema: "public", table: "products" }, () => void loadProducts())
      .on("postgres_changes", { event: "*", schema: "public", table: "product_variants" }, () => void loadProducts())
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [adminState, loadProducts, loadExtras]);

  useEffect(() => {
    const draft = loadJSON<{ cart: CartLine[]; customerName: string; phone: string } | null>(DRAFT_KEY, null);
    if (draft?.cart?.length) { setCart(draft.cart); setCustomerName(draft.customerName || "ဆိုင်လာဝယ်သူ"); setPhone(draft.phone || "-"); }
    setHolds(loadJSON<Hold[]>(HOLD_KEY, []));
    setQueue(loadJSON<QueuedSale[]>(QUEUE_KEY, []));
    draftLoaded.current = true;
  }, []);
  useEffect(() => {
    if (draftLoaded.current) saveJSON(DRAFT_KEY, { cart, customerName, phone });
  }, [cart, customerName, phone]);
  useEffect(() => { saveJSON(QUEUE_KEY, queue); }, [queue]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) =>
      (!categoryId ||
        (categoryId === POWDER_CATEGORY ? isPowderProduct(p.name_my) : p.category_id === categoryId)) &&
      (!q || `${p.name_my} ${p.sku || ""} ${p.barcode || ""}`.toLowerCase().includes(q)))
      .sort((a, b) => Number(Number(b.stock_qty || 0) > 0) - Number(Number(a.stock_qty || 0) > 0));
  }, [products, search, categoryId]);

  const linePrice = (line: CartLine) => {
    const p = productById.get(line.productId);
    const v = line.variantId ? variantById.get(line.variantId) : null;
    return Number(v?.price_mmk ?? p?.price_mmk ?? 0);
  };
  const subtotal = cart.reduce((s, l) => s + linePrice(l) * l.quantity, 0);
  const discount = Math.min(subtotal, Math.max(0,
    discountType === "percent" ? subtotal * (Number(discountValue) || 0) / 100 : Number(discountValue) || 0));
  const grand = Math.max(0, subtotal - discount);
  const tenderedNum = Number(tendered) || 0;
  const splitTotal = (Number(splitCash) || 0) + (Number(splitTransfer) || 0);
  const creditPaidNum = Number(creditPaid) || 0;
  const paidAmount = paymentMethod === "cash" ? (tenderedNum || grand)
    : paymentMethod === "split" ? splitTotal
    : paymentMethod === "credit" ? creditPaidNum : grand;
  const change = paymentMethod === "cash" ? Math.max(0, tenderedNum - grand) : 0;
  const due = paymentMethod === "credit" ? Math.max(0, grand - creditPaidNum) : 0;
  const cartCount = cart.reduce((s, l) => s + l.quantity, 0);

  const todayPaid = todayOrders.filter((o) => o.payment_status === "paid" && o.status !== "cancelled");
  const todayTotal = todayPaid.reduce((s, o) => s + Number(o.total_mmk || 0), 0);
  const zByMethod = useMemo(() => {
    const map = new Map<string, { count: number; total: number }>();
    for (const o of todayPaid) {
      const cur = map.get(o.payment_method) || { count: 0, total: 0 };
      cur.count += 1; cur.total += Number(o.total_mmk || 0);
      map.set(o.payment_method, cur);
    }
    return [...map.entries()];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayOrders]);

  function baseQty(product: Product, variant: Variant | null, qty: number) {
    if (!variant) return qty;
    return variant.is_custom ? qty : qty * Number(variant.conversion_qty);
  }
  function availableStock(productId: string, excludeKey?: string) {
    const product = productById.get(productId);
    if (!product) return 0;
    const used = cart.filter((l) => l.productId === productId && l.key !== excludeKey)
      .reduce((s, l) => s + baseQty(product, l.variantId ? variantById.get(l.variantId) || null : null, l.quantity), 0);
    return Math.max(0, Number(product.stock_qty) - used);
  }
  function validQty(product: Product, variant: Variant | null, qty: number): string {
    if (!Number.isFinite(qty) || qty <= 0) return "အရေအတွက် မှန်ကန်စွာ ဖြည့်ပါ။";
    if (variant?.is_custom) {
      const step = Number(product.custom_step_qty);
      if (!product.allow_custom_quantity || qty < Number(product.custom_min_qty) ||
        qty > Number(product.custom_max_qty) || step <= 0 ||
        Math.abs((qty - Number(product.custom_min_qty)) / step - Math.round((qty - Number(product.custom_min_qty)) / step)) > 0.000001)
        return "စိတ်ကြိုက်အလေးချိန် ပမာဏကို စစ်ဆေးပါ။";
    } else if (!Number.isInteger(qty)) return "အရေအတွက်ကို ကိန်းပြည့်သာ ထည့်ပါ။";
    return "";
  }
  function addLine(product: Product, variant: Variant | null, qty: number): boolean {
    const err = validQty(product, variant, qty);
    if (err) { setMessage(err); return false; }
    if (baseQty(product, variant, qty) > availableStock(product.id)) {
      setMessage(`လက်ကျန် မလုံလောက်ပါ။ ${product.name_my} လက်ကျန် ${num(availableStock(product.id))} ${product.base_unit_label} သာရှိသည်။`);
      return false;
    }
    const key = `${product.id}:${variant?.id || "base"}`;
    setCart((old) => {
      const ex = old.find((l) => l.key === key);
      return ex ? old.map((l) => l.key === key ? { ...l, quantity: l.quantity + qty } : l)
        : [...old, { key, productId: product.id, variantId: variant?.id || null, quantity: qty }];
    });
    setMessage("");
    return true;
  }
  function addToCart(product: Product) {
    if (priceCheckMode) { setPriceCheck(product); return; }
    const pvs = variants.filter((v) => v.product_id === product.id);
    const variant = pvs.length ? pvs.find((v) => v.id === selectedVariants[product.id]) || null : null;
    if (pvs.length && !variant) { setMessage(`${product.name_my} အတွက် အမျိုးအစား ရွေးချယ်ပါ။`); return; }
    const parsed = Number(quantities[product.id]);
    const qty = Number.isFinite(parsed) && parsed > 0 ? parsed
      : variant?.is_custom ? Number(product.custom_min_qty) || 1 : 1;
    if (addLine(product, variant, qty))
      setQuantities((old) => ({ ...old, [product.id]: "1" }));
  }
  function stepQty(product: Product, variant: Variant | undefined, dir: 1 | -1) {
    const step = variant?.is_custom ? Number(product.custom_step_qty) || 1 : 1;
    const min = variant?.is_custom ? Number(product.custom_min_qty) || step : 1;
    const cur = Number(quantities[product.id]);
    const base = Number.isFinite(cur) && cur > 0 ? cur : min;
    const next = Math.max(min, Math.round((base + dir * step) * 1000) / 1000);
    setQuantities((old) => ({ ...old, [product.id]: String(next) }));
  }
  function quickAdd(product: Product) {
    if (priceCheckMode) { setPriceCheck(product); return; }
    const pvs = variants.filter((v) => v.product_id === product.id);
    const variant = pvs.find((v) => v.id === selectedVariants[product.id])
      || pvs.find((v) => !v.is_custom) || null;
    if (pvs.length && !variant) { setMessage(`${product.name_my} အတွက် အမျိုးအစား ရွေးချယ်ပါ။`); return; }
    addLine(product, variant, 1);
  }
  function stepLine(line: CartLine, dir: 1 | -1) {
    const product = productById.get(line.productId);
    if (!product) return;
    const variant = line.variantId ? variantById.get(line.variantId) || null : null;
    const step = variant?.is_custom ? Number(product.custom_step_qty) || 1 : 1;
    const next = Math.round((line.quantity + dir * step) * 1000) / 1000;
    if (next <= 0 || (variant?.is_custom && next < Number(product.custom_min_qty))) {
      setCart((old) => old.filter((l) => l.key !== line.key)); return;
    }
    const err = validQty(product, variant, next);
    if (err) { setMessage(err); return; }
    if (baseQty(product, variant, next) > availableStock(product.id, line.key)) {
      setMessage("လက်ကျန် ထက် မကျော်နိုင်ပါ။"); return;
    }
    setMessage("");
    setCart((old) => old.map((l) => l.key === line.key ? { ...l, quantity: next } : l));
  }
  function setLineQty(line: CartLine, value: string) {
    const qty = Number(value);
    const product = productById.get(line.productId);
    if (!product || !Number.isFinite(qty) || qty <= 0) return;
    const variant = line.variantId ? variantById.get(line.variantId) || null : null;
    if (validQty(product, variant, qty)) return;
    if (baseQty(product, variant, qty) > availableStock(product.id, line.key)) {
      setMessage("လက်ကျန် ထက် မကျော်နိုင်ပါ။"); return;
    }
    setCart((old) => old.map((l) => l.key === line.key ? { ...l, quantity: qty } : l));
  }

  async function lookupCustomer() {
    const q = lookup.trim();
    if (!q) return;
    setCustomerInfo("ရှာနေသည်...");
    let { data } = await supabase.from("profiles")
      .select("id,full_name,phone,customer_code").eq("customer_code", q).maybeSingle();
    if (!data) {
      const res = await supabase.from("profiles")
        .select("id,full_name,phone,customer_code").eq("phone", q).maybeSingle();
      data = res.data;
    }
    if (!data) { setCustomerInfo("ဝယ်သူ မတွေ့ပါ။ အမည်နှင့် ဖုန်း ကိုယ်တိုင် ဖြည့်နိုင်ပါသည်။"); return; }
    const prof = data as { id: string; full_name: string | null; phone: string | null; customer_code: string | null };
    setCustomerName(prof.full_name || customerName);
    setPhone(prof.phone || phone);
    let info = `ဝယ်သူ: ${prof.full_name || "-"}${prof.customer_code ? ` · ကုဒ် ${prof.customer_code}` : ""}`;
    const { data: pts } = await supabase.from("customer_points").select("balance").eq("user_id", prof.id).maybeSingle();
    if (pts) info += ` · အမှတ် ${(pts as { balance: number }).balance}`;
    setCustomerInfo(info);
  }

  function buildReceipt(orderNumber: string): Receipt {
    return {
      orderNumber, date: new Date().toLocaleString("en-GB"),
      customer: customerName.trim(), phone: phone.trim(),
      items: cart.map((l) => {
        const p = productById.get(l.productId);
        const v = l.variantId ? variantById.get(l.variantId) : null;
        const price = linePrice(l);
        return { name: p?.name_my || "-", variant: v?.name_my || "", quantity: l.quantity,
          unit: v?.unit_label || p?.unit_label || "", price, lineTotal: price * l.quantity };
      }),
      subtotal, discount, total: grand,
      paymentLabel: PAY_LABEL[paymentMethod] || paymentMethod,
      tendered: paidAmount, change, due, reference: reference.trim(),
    };
  }
  function receiptText(r: Receipt) {
    const lines = [
      "ပဉ္စရာ ဆိုင်ပြေစာ", `အမှာစာ: ${r.orderNumber}`, `ရက်စွဲ: ${r.date}`,
      `ဝယ်သူ: ${r.customer} (${r.phone})`, "----------------",
      ...r.items.map((i) => `${i.name}${i.variant ? ` (${i.variant})` : ""} x ${num(i.quantity)} ${i.unit} = ${money(i.lineTotal)}`),
      "----------------", `စုစုပေါင်း: ${money(r.subtotal)}`,
    ];
    if (r.discount > 0) lines.push(`လျှော့ဈေး: -${money(r.discount)}`);
    lines.push(`ကျသင့်ငွေ: ${money(r.total)}`, `ပေးချေမှု: ${r.paymentLabel}`);
    if (r.reference) lines.push(`ပြေစာနံပါတ်: ${r.reference}`);
    lines.push(`လက်ခံငွေ: ${money(r.tendered)}`);
    if (r.change > 0) lines.push(`ပြန်အမ်းငွေ: ${money(r.change)}`);
    if (r.due > 0) lines.push(`အကြွေးကျန်: ${money(r.due)}`);
    lines.push("ကျေးဇူးတင်ပါသည်။");
    return lines.join("\n");
  }

  async function executeSale(sale: QueuedSale): Promise<{ orderId: string; orderNumber: string }> {
    // Already recorded under this sale id? (queued retry / lost response)
    const { data: existing, error: existingError } = await supabase
      .from("orders").select("id,order_number")
      .eq("client_request_id", sale.id).maybeSingle();
    if (existing) {
      const row = existing as { id: string; order_number?: string };
      return { orderId: row.id, orderNumber: row.order_number || row.id };
    }
    if (existingError && !isMissingColumn(existingError)) throw existingError;

    // No silent split/credit -> cash fallback: a rejected method must
    // surface as an error and the sale must not be recorded as cash.
    const { data, error } = await supabase.rpc("pyinsara_pos_create_sale", sale.params);
    if (error) throw error;
    const orderId = data as string;
    // Tolerant idempotency stamp (column may not exist yet).
    await supabase.from("orders").update({ client_request_id: sale.id }).eq("id", orderId);
    // Correct server total for discount (orders.total_mmk exists in schema); tolerant.
    if (sale.discount > 0) {
      await supabase.from("orders").update({ total_mmk: sale.grand }).eq("id", orderId);
    }
    // Extra columns exist only after POS SQL; ignore failure.
    await supabase.from("orders").update({
      discount_mmk: sale.discount, tendered_mmk: sale.tendered,
      change_mmk: sale.change, payment_reference: sale.reference || null,
      credit_due_mmk: sale.due,
    }).eq("id", orderId);
    const { data: order } = await supabase.from("orders")
      .select("order_number").eq("id", orderId).maybeSingle();
    return { orderId, orderNumber: (order as { order_number?: string } | null)?.order_number || orderId };
  }

  async function completeSale() {
    if (saving || saleGuard.current || cart.length === 0) return;
    if (!customerName.trim() || !phone.trim()) { setMessage("ဝယ်သူအမည်နှင့် ဖုန်းနံပါတ် ဖြည့်ပါ။"); return; }
    if (paymentMethod === "cash" && tenderedNum > 0 && tenderedNum < grand) {
      setMessage("လက်ခံငွေ ကျသင့်ငွေထက် နည်းနေပါသည်။"); return;
    }
    if (paymentMethod === "split" && Math.abs(splitTotal - grand) > 0.01) {
      setMessage(`ငွေသား + ငွေလွှဲ စုစုပေါင်း ${money(grand)} ဖြစ်ရပါမည်။`); return;
    }
    if (paymentMethod === "credit") {
      if (customerName.trim() === "ဆိုင်လာဝယ်သူ" || phone.trim() === "-") {
        setMessage("အကြွေးအတွက် ဝယ်သူအမည်နှင့် ဖုန်းနံပါတ် အမှန် ဖြည့်ပါ။"); return;
      }
      if (creditPaidNum >= grand) { setMessage("အပြည့်ပေးချေပါက ငွေသားဖြင့် ရောင်းပါ။"); return; }
    }
    const detail = [
      "ဆိုင်တွင်ဝယ်ယူ",
      discount > 0 ? `လျှော့ဈေး ${money(discount)}` : "",
      paymentMethod === "split" ? `ငွေသား ${money(Number(splitCash) || 0)} + ငွေလွှဲ ${money(Number(splitTransfer) || 0)}` : "",
      paymentMethod === "credit" ? `အကြွေး ပေးပြီး ${money(creditPaidNum)} ကျန် ${money(due)}` : "",
      reference.trim() ? `ပြေစာနံပါတ် ${reference.trim()}` : "",
    ].filter(Boolean).join(" | ");
    const sale: QueuedSale = {
      id: crypto.randomUUID(), at: new Date().toISOString(),
      params: {
        p_items: cart.map((l) => ({ product_id: l.productId, variant_id: l.variantId, quantity: l.quantity })),
        p_customer_name: customerName.trim(), p_phone: phone.trim(),
        p_delivery_address: detail, p_payment_method: paymentMethod,
      },
      receipt: buildReceipt(""), grand, discount,
      reference: reference.trim(), due, tendered: paidAmount, change,
    };
    saleGuard.current = true;
    setSaving(true); setMessage(""); setNotice("");
    try {
      const { orderId, orderNumber } = await executeSale(sale);
      setReceipt({ ...sale.receipt, orderId, orderNumber });
      setNotice("အရောင်းအောင်မြင်ပါပြီ။");
      resetAfterSale();
      await loadProducts(); await loadExtras();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const offline = !navigator.onLine || /fetch|network|failed/i.test(msg);
      if (offline) {
        setQueue((old) => [...old, sale]);
        setReceipt({ ...sale.receipt, orderNumber: "အင်တာနက်ရမှ သိမ်းမည်" });
        setNotice("အင်တာနက် မရသဖြင့် အရောင်းကို စောင့်ဆိုင်းစာရင်းတွင် သိမ်းထားပါသည်။ Stock ကို sync ဖြစ်မှ လျှော့ပါမည်။");
        resetAfterSale();
      } else {
        setMessage("အရောင်း မအောင်မြင်ပါ။ မှတ်တမ်းမဝင်ပါ။ လက်ကျန်နှင့် ငွေပေးချေနည်းလမ်း စစ်ပြီး ပြန်ကြိုးစားပါ။");
      }
    }
    saleGuard.current = false;
    setSaving(false);
  }
  function resetAfterSale() {
    setCart([]); setCustomerName("ဆိုင်လာဝယ်သူ"); setPhone("-");
    setDiscountValue(""); setTendered(""); setSplitCash(""); setSplitTransfer("");
    setReference(""); setCreditPaid(""); setCustomerInfo(""); setLookup("");
  }
  const retryQueue = useCallback(async () => {
    if (queueLock.current) return;
    const pending = loadJSON<QueuedSale[]>(QUEUE_KEY, []);
    if (!pending.length) return;
    queueLock.current = true;
    try {
    const remaining: QueuedSale[] = [];
    let done = 0;
    for (const sale of pending) {
      try { await executeSale(sale); done += 1; }
      catch { remaining.push(sale); }
    }
    setQueue(remaining);
    if (done) { setNotice(`စောင့်ဆိုင်းအရောင်း ${done} ခု သိမ်းဆည်းပြီးပါပြီ။`); void loadProducts(); void loadExtras(); }
    if (remaining.length) setMessage(`စောင့်ဆိုင်းအရောင်း ${remaining.length} ခု မအောင်မြင်သေးပါ။`);
    } finally { queueLock.current = false; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const onOnline = () => void retryQueue();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [retryQueue]);

  function holdBill() {
    if (!cart.length) return;
    if (holds.length >= 5) { setMessage("ဆိုင်းထားသော စာရင်း ၅ ခုအထိသာ ရပါသည်။"); return; }
    const name = customerName.trim() !== "ဆိုင်လာဝယ်သူ" ? customerName.trim()
      : `စာရင်း ${holds.length + 1}`;
    const next = [...holds, { id: crypto.randomUUID(), name, at: new Date().toLocaleTimeString("en-GB"), cart, customerName, phone }];
    setHolds(next); saveJSON(HOLD_KEY, next);
    setCart([]); setNotice(`"${name}" စာရင်းကို ဆိုင်းထားပါပြီ။`);
  }
  function recallHold(hold: Hold) {
    setCart(hold.cart); setCustomerName(hold.customerName); setPhone(hold.phone);
    const next = holds.filter((h) => h.id !== hold.id);
    setHolds(next); saveJSON(HOLD_KEY, next); setShowHolds(false);
  }
  function deleteHold(id: string) {
    const next = holds.filter((h) => h.id !== id);
    setHolds(next); saveJSON(HOLD_KEY, next);
  }

  function onSearchEnter() {
    const q = search.trim().toLowerCase();
    if (!q) return;
    const exact = products.find((p) =>
      (p.barcode || "").toLowerCase() === q || (p.sku || "").toLowerCase() === q);
    if (exact) { quickAdd(exact); setSearch(""); }
  }
  function stopScan() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null; setScanning(false);
  }
  async function startScan() {
    const Detector = (window as unknown as { BarcodeDetector?: new (o: object) => { detect: (s: HTMLVideoElement) => Promise<{ rawValue: string }[]> } }).BarcodeDetector;
    if (!Detector || !navigator.mediaDevices?.getUserMedia) {
      setMessage("ဤဖုန်းတွင် Barcode scan မရပါ။ Barcode နံပါတ် ရိုက်ရှာပါ။"); return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      streamRef.current = stream; setScanning(true);
      setTimeout(async () => {
        if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play().catch(() => {}); }
        const detector = new Detector({ formats: ["ean_13", "ean_8", "code_128", "code_39", "upc_a", "qr_code"] });
        const tick = async () => {
          if (!streamRef.current || !videoRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            if (codes.length) {
              const code = codes[0].rawValue;
              stopScan();
              const found = products.find((p) => p.barcode === code || p.sku === code);
              if (found) quickAdd(found);
              else { setSearch(code); setMessage(`Barcode ${code} နှင့် ကိုက်သော ပစ္စည်း မတွေ့ပါ။`); }
              return;
            }
          } catch { /* keep scanning */ }
          setTimeout(tick, 400);
        };
        void tick();
      }, 100);
    } catch { setMessage("ကင်မရာ ဖွင့်မရပါ။ ခွင့်ပြုချက် စစ်ပါ။"); }
  }

  function startVoice() {
    const Rec = (window as unknown as { SpeechRecognition?: new () => Record<string, unknown>; webkitSpeechRecognition?: new () => Record<string, unknown> }).SpeechRecognition
      || (window as unknown as { webkitSpeechRecognition?: new () => Record<string, unknown> }).webkitSpeechRecognition;
    if (!Rec) { setMessage("ဤဖုန်းတွင် အသံဖြင့် မှာယူခြင်း မရပါ။ စာရိုက်ရှာပါ။"); return; }
    const rec = new Rec() as {
      lang: string; interimResults: boolean; start: () => void;
      onresult: ((e: { results: { [i: number]: { [j: number]: { transcript: string } } } }) => void) | null;
      onerror: (() => void) | null; onend: (() => void) | null;
    };
    rec.lang = "my-MM"; rec.interimResults = false;
    setListening(true); setVoiceText("နားထောင်နေသည်... ပစ္စည်းအမည်နှင့် အရေအတွက် ပြောပါ");
    rec.onresult = (e) => {
      const transcript = e.results[0][0].transcript;
      setVoiceText(transcript);
      const clauses = transcript.split(/[,၊]|နှင့်|ပြီး/).map((c) => c.trim()).filter(Boolean);
      const proposal: { product: Product; quantity: number }[] = [];
      for (const clause of clauses.length ? clauses : [transcript]) {
        const compact = clause.replace(/\s+/g, "");
        let best: Product | null = null; let bestScore = 0;
        for (const p of products) {
          const name = p.name_my.replace(/\s+/g, "");
          let score = 0;
          if (compact.includes(name)) score = name.length * 2;
          else {
            for (const token of p.name_my.split(/\s+/)) if (token.length > 1 && clause.includes(token)) score += token.length;
          }
          if (score > bestScore) { bestScore = score; best = p; }
        }
        if (best && bestScore >= 2) proposal.push({ product: best, quantity: parseQtyNear(clause) });
      }
      setVoiceProposal(proposal);
      if (!proposal.length) setMessage("ပြောသောပစ္စည်း မတွေ့ပါ။ အမည်ကို ရှင်းရှင်း ပြန်ပြောပါ။");
    };
    rec.onerror = () => { setListening(false); setMessage("အသံ မကြားရပါ။ ပြန်ကြိုးစားပါ။"); };
    rec.onend = () => setListening(false);
    try { rec.start(); } catch { setListening(false); }
  }
  function confirmVoice() {
    let added = 0;
    for (const item of voiceProposal) {
      const pvs = variants.filter((v) => v.product_id === item.product.id);
      const variant = pvs.find((v) => !v.is_custom) || null;
      const qty = variant || !pvs.length ? Math.max(1, Math.round(item.quantity)) : 1;
      if (addLine(item.product, variant, qty)) added += 1;
    }
    setVoiceProposal([]); setVoiceText("");
    if (added) setNotice(`အသံမှာယူမှုမှ ပစ္စည်း ${added} မျိုး ထည့်ပြီးပါပြီ။`);
  }

  async function loadPriorReturns(orderId: string): Promise<Record<string, number> | null> {
    const { data, error } = await supabase.from("py_pos_returns")
      .select("items").eq("order_id", orderId);
    if (error) return null;
    const prior: Record<string, number> = {};
    for (const row of (data || []) as { items?: unknown }[]) {
      const items = Array.isArray(row.items) ? row.items : [];
      for (const it of items as { product_id?: string | null; name?: string; quantity?: number }[]) {
        const key = it.product_id || `name:${it.name || ""}`;
        prior[key] = (prior[key] || 0) + Number(it.quantity || 0);
      }
    }
    return prior;
  }
  function returnRemaining(item: ReturnItem, prior: Record<string, number>) {
    // Cumulative remaining per product across all lines of this order.
    const key = item.product_id || `name:${item.product_name_my}`;
    const ordered = returnItems
      .filter((i) => (i.product_id || `name:${i.product_name_my}`) === key)
      .reduce((sum, i) => sum + Number(i.quantity || 0), 0);
    return Math.max(0, ordered - (prior[key] || 0));
  }

  async function searchReturnOrder() {
    const no = returnOrderNo.trim();
    if (!no || returnGuard.current) return;
    const { data: order } = await supabase.from("orders")
      .select("id,order_number").eq("order_number", no).maybeSingle();
    if (!order) { setMessage("အမှာစာ မတွေ့ပါ။ နံပါတ် စစ်ပါ။"); setReturnOrder(null); setReturnItems([]); return; }
    const ord = order as { id: string; order_number: string };
    const [{ data: items }, prior] = await Promise.all([
      supabase.from("order_items")
        .select("id,product_id,product_name_my,quantity,unit_price_mmk,line_total_mmk")
        .eq("order_id", ord.id),
      loadPriorReturns(ord.id),
    ]);
    setReturnOrder(ord);
    setReturnItems((items || []) as ReturnItem[]);
    setReturnQty({});
    returnIdemRef.current = "";
    if (prior === null) {
      setReturnPrior({}); setReturnPriorLoaded(false);
      setMessage("ယခင်ပြန်အမ်းမှတ်တမ်း ရယူမရပါ။ ပြန်အမ်းမှု တင်၍ မရသေးပါ။");
    } else {
      setReturnPrior(prior); setReturnPriorLoaded(true);
    }
  }

  async function submitReturn() {
    if (!returnOrder || returnGuard.current) return;
    if (!returnPriorLoaded) { setMessage("ယခင်ပြန်အမ်းမှတ်တမ်း ရယူမရပါ။ ပြန်ရှာပြီး ထပ်စမ်းပါ။"); return; }
    const lines = returnItems
      .map((i) => ({ item: i, qty: Number(returnQty[i.id] || 0) }))
      .filter((l) => l.qty > 0);
    if (!lines.length || lines.some((l) => !Number.isFinite(l.qty))) {
      setMessage("ပြန်အမ်းမည့် အရေအတွက် ဖြည့်ပါ။"); return;
    }
    // Aggregate per product and block exceeding cumulative remaining.
    const wanted = new Map<string, number>();
    for (const l of lines) {
      const key = l.item.product_id || `name:${l.item.product_name_my}`;
      wanted.set(key, (wanted.get(key) || 0) + l.qty);
    }
    for (const l of lines) {
      const key = l.item.product_id || `name:${l.item.product_name_my}`;
      if ((wanted.get(key) || 0) > returnRemaining(l.item, returnPrior) + 1e-9) {
        setMessage(`${l.item.product_name_my} ပြန်အမ်းနိုင်သော ကျန်အရေအတွက် ${num(returnRemaining(l.item, returnPrior))} သာ ရှိပါသည်။`);
        return;
      }
    }
    const amount = lines.reduce((sum, l) => sum + Number(l.item.unit_price_mmk) * l.qty, 0);
    if (!confirm(`ပြန်အမ်းငွေ ${money(amount)} မှတ်တမ်းတင်ပြီး လက်ကျန် ပြန်တိုးမှာ သေချာပါသလား။`)) return;

    returnGuard.current = true;
    setReturnBusy(true);
    try {
      // Fresh prior check right before recording.
      const prior = await loadPriorReturns(returnOrder.id);
      if (prior === null) { setMessage("ယခင်ပြန်အမ်းမှတ်တမ်း ရယူမရပါ။ ထပ်စမ်းပါ။"); return; }
      setReturnPrior(prior);
      for (const l of lines) {
        const key = l.item.product_id || `name:${l.item.product_name_my}`;
        if ((wanted.get(key) || 0) > returnRemaining(l.item, prior) + 1e-9) {
          setMessage(`${l.item.product_name_my} ပြန်အမ်းနိုင်သော ကျန်အရေအတွက် ${num(returnRemaining(l.item, prior))} သာ ရှိပါသည်။`);
          return;
        }
      }
      if (!returnIdemRef.current) returnIdemRef.current = crypto.randomUUID();
      const row = {
        order_id: returnOrder.id, order_number: returnOrder.order_number,
        items: lines.map((l) => ({ product_id: l.item.product_id, name: l.item.product_name_my, quantity: l.qty, unit_price_mmk: l.item.unit_price_mmk })),
        amount_mmk: amount,
      };
      let { error } = await supabase.from("py_pos_returns")
        .insert({ ...row, idempotency_key: returnIdemRef.current });
      if (error && isMissingColumn(error)) {
        const retry = await supabase.from("py_pos_returns").insert(row);
        error = retry.error;
      }
      if (error && error.code === "23505") {
        setNotice("ဤပြန်အမ်းမှုကို မှတ်တမ်းတင်ထားပြီးဖြစ်သည်။ လက်ကျန် ထပ်မတိုးပါ။");
        returnIdemRef.current = "";
        setReturnOrder(null); setReturnItems([]); setReturnOrderNo("");
        return;
      }
      if (error) { setMessage("ပြန်အမ်းမှတ်တမ်း သိမ်းမရပါ။ POS SQL run ထားခြင်း ရှိ/မရှိ စစ်ပါ။"); return; }

      // Restock from a fresh stock read, aggregated per product.
      let restockFailed = false;
      for (const [key, qty] of wanted) {
        if (key.startsWith("name:")) continue;
        const { data: fresh, error: readError } = await supabase
          .from("products").select("id,stock_qty").eq("id", key).maybeSingle();
        if (readError || !fresh) { restockFailed = true; continue; }
        const { error: updateError } = await supabase.from("products")
          .update({ stock_qty: Number((fresh as { stock_qty: number }).stock_qty || 0) + qty })
          .eq("id", key);
        if (updateError) restockFailed = true;
      }
      setNotice(restockFailed
        ? `ပြန်အမ်းငွေ ${money(amount)} မှတ်တမ်းတင်ပြီးပါပြီ။ လက်ကျန် ပြန်တိုးရာတွင် အမှားရှိသဖြင့် စစ်ဆေးပါ။`
        : `ပြန်အမ်းငွေ ${money(amount)} မှတ်တမ်းတင်ပြီး လက်ကျန် ပြန်တိုးပြီးပါပြီ။`);
      returnIdemRef.current = "";
      setReturnOrder(null); setReturnItems([]); setReturnOrderNo("");
      await loadProducts(); await loadExtras();
    } finally {
      returnGuard.current = false;
      setReturnBusy(false);
    }
  }

  function exportCSV() {
    const rows = [["order_number", "customer", "payment_method", "payment_status", "status", "total_mmk", "created_at"],
      ...todayOrders.map((o) => [o.order_number, o.customer_name, o.payment_method, o.payment_status, o.status, String(o.total_mmk), o.created_at])];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = `pyinsara-pos-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
    URL.revokeObjectURL(url);
  }
  async function shareReceipt() {
    if (!receipt) return;
    const text = receiptText(receipt);
    try {
      if (navigator.share) await navigator.share({ title: "ပဉ္စရာ ပြေစာ", text });
      else { await navigator.clipboard.writeText(text); setNotice("ပြေစာ ကူးယူပြီးပါပြီ။"); }
    } catch { /* user cancelled */ }
  }

  async function savePosReceiptAsImage() {
    if (!receipt || savingReceiptImage) return;
    setSavingReceiptImage(true);
    try {
      const result = await saveReceiptImage({
        title: "ပဉ္စရာ",
        subtitle: "ဆိုင်ပြေစာ",
        metaLines: [
          `အမှာစာ: ${receipt.orderNumber}`,
          `ရက်စွဲ: ${receipt.date}`,
          `ဝယ်သူ: ${receipt.customer} (${receipt.phone})`,
        ],
        items: receipt.items.map((item) => ({
          name: `${item.name}${item.variant ? ` (${item.variant})` : ""}`,
          detail: `${money(item.price)} × ${num(item.quantity)} ${item.unit}`.trim(),
          amount: money(item.lineTotal),
        })),
        summaryLines: [
          { label: "စုစုပေါင်း", value: money(receipt.subtotal) },
          ...(receipt.discount > 0 ? [{ label: "လျှော့ဈေး", value: `-${money(receipt.discount)}` }] : []),
          { label: "ကျသင့်ငွေ", value: money(receipt.total), bold: true },
          { label: "ပေးချေမှု", value: receipt.paymentLabel },
          ...(receipt.reference ? [{ label: "ပြေစာနံပါတ်", value: receipt.reference }] : []),
          { label: "လက်ခံငွေ", value: money(receipt.tendered) },
          ...(receipt.change > 0 ? [{ label: "ပြန်အမ်းငွေ", value: money(receipt.change) }] : []),
          ...(receipt.due > 0 ? [{ label: "အကြွေးကျန်", value: money(receipt.due), bold: true, danger: true }] : []),
        ],
        qrSvg: receiptQrRef.current?.querySelector("svg"),
        qrCaption: receipt.orderId ? "အမှာစာ QR" : undefined,
        fileName: `pyinsara-pos-receipt-${receipt.orderNumber || receipt.date}`,
      });
      setNotice(result === "shared" ? "ပြေစာပုံ မျှဝေရန် ဖွင့်ပြီးပါပြီ။" : "ပြေစာပုံ သိမ်းပြီးပါပြီ။");
    } catch {
      setNotice("ပြေစာပုံ သိမ်းမရပါ။ ထပ်ကြိုးစားပါ။");
    } finally {
      setSavingReceiptImage(false);
    }
  }

  if (adminState === "checking") return <main className="w-full max-w-full overflow-x-clip p-4"><OwlLoader /></main>;
  if (adminState === "denied") return (
    <main className="mx-auto w-full max-w-xl overflow-x-clip p-4 text-center sm:p-6">
      <p className="rounded-2xl border border-red-200 bg-red-50 p-6 font-bold text-red-800">
        ဤစာမျက်နှာကို စီမံခန့်ခွဲသူသာ အသုံးပြုနိုင်ပါသည်။
      </p>
    </main>
  );

  const bestSellers = bestSellerIds.map((id) => productById.get(id)).filter(Boolean) as Product[];
  const inputCls = "w-full min-w-0 max-w-full rounded-lg border border-[#d9c9b3] bg-white p-2.5 text-sm outline-none focus:border-[#791E30]";
  const chipCls = (active: boolean) => `max-w-full shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-bold ${active ? "bg-[#791E30] text-white" : "border border-[#d9c9b3] bg-white text-[#791E30]"}`;

  return (
    <main className="mx-auto w-full min-w-0 max-w-7xl space-y-4 overflow-x-clip p-3 pb-24 text-[#302326] lg:pb-4">
      <style>{`@media print { body * { visibility: hidden !important; } #pos-print-area, #pos-print-area * { visibility: visible !important; } #pos-print-area svg { width: 96px; height: 96px; } #pos-print-area { position: absolute; left: 0; top: 0; width: 72mm; padding: 2mm; font-size: 12px; color: #000; background: #fff; } }`}</style>

      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-extrabold text-[#791E30]">ဆိုင်အရောင်း</h1>
          <p className="break-words text-xs text-stone-500">ဆိုင်တွင် တိုက်ရိုက်ရောင်းချခြင်း · လက်ကျန် အလိုအလျောက်လျှော့မည်</p>
        </div>
        <a href="/admin" className="shrink-0 whitespace-nowrap rounded-full border border-[#B99558] bg-white px-3 py-1.5 text-xs font-bold">← စီမံခန့်ခွဲမှု</a>
      </div>

      <section className="flex min-w-0 flex-wrap items-center gap-2 rounded-2xl bg-[#541522] px-3 py-2.5 text-white">
        <span className="text-xs">ယနေ့အရောင်း</span>
        <span className="font-extrabold text-[#e2c17d]">{money(todayTotal)}</span>
        <span className="text-xs opacity-80">{todayPaid.length} စောင်</span>
        <span className="flex w-full min-w-0 flex-wrap gap-1.5 sm:ml-auto sm:w-auto">
          <button onClick={() => setShowZ(!showZ)} className="min-w-0 flex-1 whitespace-nowrap rounded-full bg-white/10 px-2 py-1 text-xs font-bold sm:flex-none sm:px-3">နေ့ပိတ်စာရင်း</button>
          <button onClick={exportCSV} className="min-w-0 flex-1 whitespace-nowrap rounded-full bg-white/10 px-2 py-1 text-xs font-bold sm:flex-none sm:px-3">CSV ထုတ်ရန်</button>
          <button onClick={() => setShowReturn(!showReturn)} className="min-w-0 flex-1 whitespace-nowrap rounded-full bg-white/10 px-2 py-1 text-xs font-bold sm:flex-none sm:px-3">ပြန်အမ်းရန်</button>
        </span>
      </section>

      {showZ && (
        <section id="pos-print-area" className="min-w-0 max-w-full overflow-x-clip rounded-2xl border border-[#B99558] bg-white p-3 sm:p-4">
          <h2 className="font-extrabold text-[#791E30]">နေ့ပိတ်စာရင်း · {new Date().toLocaleDateString("en-GB")}</h2>
          {zByMethod.length === 0 ? <p className="mt-2 text-sm text-stone-500">ယနေ့ အရောင်း မရှိသေးပါ။</p> :
            zByMethod.map(([method, v]) => (
              <div key={method} className="mt-2 flex min-w-0 justify-between gap-2 border-b pb-1 text-sm">
                <span className="min-w-0 break-words">{PAY_LABEL[method] || method} · {v.count} စောင်</span><b className="shrink-0 text-right">{money(v.total)}</b>
              </div>
            ))}
          <div className="mt-2 flex min-w-0 justify-between gap-2 font-extrabold"><span className="min-w-0">စုစုပေါင်း</span><span className="shrink-0 text-right">{money(todayTotal)}</span></div>
          <button onClick={() => window.print()} className="mt-3 rounded-full bg-[#791E30] px-4 py-2 text-xs font-bold text-white print:hidden">ပုံနှိပ်ရန်</button>
        </section>
      )}

      {showReturn && (
        <section className="min-w-0 max-w-full space-y-3 overflow-x-clip rounded-2xl border border-[#B99558] bg-white p-3 sm:p-4">
          <h2 className="font-extrabold text-[#791E30]">ပစ္စည်းပြန် / ငွေပြန်အမ်း</h2>
          <div className="flex min-w-0 gap-2">
            <input value={returnOrderNo} onChange={(e) => setReturnOrderNo(e.target.value)}
              placeholder="အမှာစာနံပါတ်" className={`${inputCls} min-w-0 flex-1`} />
            <button onClick={() => void searchReturnOrder()} className="shrink-0 rounded-lg bg-[#791E30] px-4 text-sm font-bold text-white">ရှာရန်</button>
          </div>
          {returnItems.map((i) => (
            <div key={i.id} className="flex items-center justify-between gap-2 border-b pb-2 text-sm">
              <span className="min-w-0 flex-1 break-words">{i.product_name_my} · ဝယ်ထား {num(Number(i.quantity))} · ပြန်အမ်းနိုင် {num(returnRemaining(i, returnPrior))} · {money(Number(i.unit_price_mmk))}</span>
              <input type="number" min="0" max={returnRemaining(i, returnPrior)} value={returnQty[i.id] || ""}
                onChange={(e) => setReturnQty({ ...returnQty, [i.id]: e.target.value })}
                placeholder="ပြန်အရေအတွက်" className="w-24 min-w-0 shrink rounded-lg border p-2 text-sm sm:w-28 sm:shrink-0" />
            </div>
          ))}
          {returnOrder && (
            <button disabled={returnBusy || !returnPriorLoaded} onClick={() => void submitReturn()} className="max-w-full whitespace-normal rounded-xl bg-[#791E30] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">
              {returnBusy ? "မှတ်တမ်းတင်နေသည်..." : "ပြန်အမ်းမှု မှတ်တမ်းတင်ရန်"}
            </button>
          )}
        </section>
      )}

      {message && <div className="min-w-0 break-words rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{message}</div>}
      {notice && <div className="min-w-0 break-words rounded-xl border border-green-300 bg-green-50 p-3 text-sm text-green-800">{notice}</div>}
      {queue.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <span className="min-w-0 break-words">စောင့်ဆိုင်းအရောင်း {queue.length} ခု ရှိသည်။ လက်ကျန်ကို sync ဖြစ်မှ လျှော့ပါမည်။</span>
          <button onClick={() => void retryQueue()} className="rounded-full bg-amber-600 px-3 py-1 text-xs font-bold text-white">ယခု ပြန်သိမ်းရန်</button>
        </div>
      )}

      {receipt && (
        <section className="min-w-0 max-w-full space-y-3 overflow-x-clip rounded-2xl border border-green-300 bg-white p-3 sm:p-4">
          <div id="pos-print-area" className="mx-auto w-full min-w-0 max-w-sm space-y-1 break-words text-sm">
            <p className="text-center text-base font-extrabold text-[#791E30]">ပဉ္စရာ ဆိုင်ပြေစာ</p>
            <p>အမှာစာ: {receipt.orderNumber}</p>
            <p>ရက်စွဲ: {receipt.date}</p>
            <p>ဝယ်သူ: {receipt.customer} ({receipt.phone})</p>
            <div className="border-t border-dashed pt-1">
              {receipt.items.map((i, idx) => (
                <div key={idx} className="flex min-w-0 justify-between gap-2">
                  <span className="min-w-0 break-words">{i.name}{i.variant ? ` (${i.variant})` : ""} x {num(i.quantity)} {i.unit}</span>
                  <span className="shrink-0 text-right">{money(i.lineTotal)}</span>
                </div>
              ))}
            </div>
            <div className="border-t border-dashed pt-1">
              <div className="flex min-w-0 justify-between gap-2"><span>စုစုပေါင်း</span><span className="min-w-0 break-all text-right">{money(receipt.subtotal)}</span></div>
              {receipt.discount > 0 && <div className="flex min-w-0 justify-between gap-2"><span>လျှော့ဈေး</span><span className="min-w-0 break-all text-right">-{money(receipt.discount)}</span></div>}
              <div className="flex min-w-0 justify-between gap-2 font-extrabold"><span>ကျသင့်ငွေ</span><span className="min-w-0 break-all text-right">{money(receipt.total)}</span></div>
              <div className="flex min-w-0 justify-between gap-2"><span>ပေးချေမှု</span><span className="min-w-0 break-all text-right">{receipt.paymentLabel}</span></div>
              {receipt.reference && <div className="flex min-w-0 justify-between gap-2"><span>ပြေစာနံပါတ်</span><span className="min-w-0 break-all text-right">{receipt.reference}</span></div>}
              <div className="flex min-w-0 justify-between gap-2"><span>လက်ခံငွေ</span><span className="min-w-0 break-all text-right">{money(receipt.tendered)}</span></div>
              {receipt.change > 0 && <div className="flex min-w-0 justify-between gap-2"><span>ပြန်အမ်းငွေ</span><span className="min-w-0 break-all text-right">{money(receipt.change)}</span></div>}
              {receipt.due > 0 && <div className="flex min-w-0 justify-between gap-2 font-bold text-red-700"><span>အကြွေးကျန်</span><span className="min-w-0 break-all text-right">{money(receipt.due)}</span></div>}
            </div>
            {receipt.orderId && (
              <div ref={receiptQrRef} className="flex flex-col items-center gap-1 pt-2">
                <QRCodeSVG value={`https://pyinsara.vercel.app/orders/${receipt.orderId}`} size={96} level="M" />
                <p className="text-center text-xs">အမှာစာ QR</p>
              </div>
            )}
            <p className="pt-1 text-center">ကျေးဇူးတင်ပါသည်။</p>
          </div>
          <div className="flex flex-wrap justify-center gap-2 print:hidden">
            <button onClick={() => window.print()} className="rounded-full bg-[#791E30] px-4 py-2 text-xs font-bold text-white">ပြေစာ ပုံနှိပ်ရန်</button>
            <button disabled={savingReceiptImage} onClick={() => void savePosReceiptAsImage()} className="rounded-full bg-[#B99558] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{savingReceiptImage ? "သိမ်းနေသည်…" : "ပုံအဖြစ် သိမ်းရန်"}</button>
            <button onClick={() => void shareReceipt()} className="rounded-full border border-[#B99558] px-4 py-2 text-xs font-bold text-[#791E30]">မျှဝေ / ကူးယူရန်</button>
            <a href="/community" className="rounded-full border border-[#B99558] px-4 py-2 text-xs font-bold text-[#791E30]">စကားပြောမှ ပို့ရန်</a>
            <button onClick={() => setReceipt(null)} className="rounded-full bg-green-700 px-4 py-2 text-xs font-bold text-white">ဆက်လက်ရောင်းချမည်</button>
          </div>
        </section>
      )}

      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <section className="min-w-0 max-w-full space-y-3">
          <div className="flex min-w-0 gap-1.5">
            <input value={search} onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") onSearchEnter(); }}
              placeholder="အမည် / SKU / Barcode ရှာရန် (Enter = တန်းထည့်)"
              className="min-w-0 flex-1 rounded-full border border-[#d9c9b3] bg-white px-4 py-2.5 text-sm outline-none focus:border-[#791E30]" />
            <button onClick={() => void startScan()} aria-label="Barcode scan" className="shrink-0 rounded-full bg-[#791E30] px-3 text-sm text-white">▦</button>
            <button onClick={startVoice} aria-label="အသံဖြင့် မှာရန်" className={`shrink-0 rounded-full px-3 text-sm text-white ${listening ? "animate-pulse bg-red-600" : "bg-[#541522]"}`}>🎙️</button>
            <button onClick={() => { setPriceCheckMode(!priceCheckMode); setPriceCheck(null); }}
              className={`shrink-0 rounded-full px-3 text-xs font-bold ${priceCheckMode ? "bg-[#e2c17d] text-[#541522]" : "border border-[#d9c9b3] bg-white text-[#791E30]"}`}>
              ဈေးစစ်
            </button>
          </div>

          {scanning && (
            <div className="relative max-w-full overflow-hidden rounded-2xl bg-black">
              <video ref={videoRef} playsInline muted className="h-56 w-full object-cover" />
              <button onClick={stopScan} className="absolute right-2 top-2 rounded-full bg-white px-3 py-1 text-xs font-bold">ပိတ်ရန်</button>
              <p className="absolute inset-x-0 bottom-2 text-center text-xs text-white">Barcode ကို ကင်မရာရှေ့ ပြပါ</p>
            </div>
          )}
          {voiceText && (
            <div className="min-w-0 max-w-full space-y-2 overflow-x-clip rounded-2xl border border-[#B99558] bg-[#F7F1E8] p-3 text-sm">
              <p className="break-words">🎙️ {voiceText}</p>
              {voiceProposal.map((v, i) => (
                <p key={i} className="break-words font-bold text-[#791E30]">{v.product.name_my} x {num(v.quantity)} · {money(Number(v.product.price_mmk) * v.quantity)}</p>
              ))}
              {voiceProposal.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  <button onClick={confirmVoice} className="rounded-full bg-[#791E30] px-4 py-1.5 text-xs font-bold text-white">စာရင်းထဲ ထည့်ရန်</button>
                  <button onClick={() => { setVoiceProposal([]); setVoiceText(""); }} className="rounded-full border px-4 py-1.5 text-xs font-bold">မထည့်တော့ပါ</button>
                </div>
              )}
            </div>
          )}
          {priceCheck && (
            <div className="min-w-0 break-words rounded-2xl border border-[#e2c17d] bg-[#F7F1E8] p-3 text-sm">
              <b className="text-[#791E30]">{priceCheck.name_my}</b> · ဈေး {money(Number(priceCheck.price_mmk))}
              · လက်ကျန် {num(Number(priceCheck.stock_qty))} {priceCheck.base_unit_label}
            </div>
          )}

          {(
            <div className="flex max-w-full gap-1.5 overflow-x-auto overscroll-x-contain pb-1 [-webkit-overflow-scrolling:touch]">
              <button onClick={() => setCategoryId("")} className={chipCls(!categoryId)}>အားလုံး</button>
              <button onClick={() => setCategoryId(POWDER_CATEGORY)} className={chipCls(categoryId === POWDER_CATEGORY)}>{POWDER_CATEGORY}</button>
              {categories.filter((c) => c.name_my !== POWDER_CATEGORY).map((c) => (
                <button key={c.id} onClick={() => setCategoryId(c.id)} className={chipCls(categoryId === c.id)}>{c.name_my}</button>
              ))}
            </div>
          )}
          {bestSellers.length > 0 && !search && (
            <div>
              <p className="mb-1.5 text-xs font-bold text-stone-500">အရောင်းရဆုံး · နှိပ်လျှင် တန်းထည့်</p>
              <div className="flex max-w-full gap-1.5 overflow-x-auto overscroll-x-contain pb-1 [-webkit-overflow-scrolling:touch]">
                {bestSellers.map((p) => (
                  <button key={p.id} onClick={() => quickAdd(p)} className="max-w-[85vw] shrink-0 truncate whitespace-nowrap rounded-full bg-[#e2c17d] px-3 py-1.5 text-xs font-bold text-[#541522]">
                    {p.name_my} · {money(Number(p.price_mmk))}
                  </button>
                ))}
              </div>
            </div>
          )}

          {loading ? <OwlLoader className="!min-h-[180px]" /> :
            filteredProducts.length === 0 ? (
              <p className="rounded-xl bg-white p-8 text-center text-stone-500">ကုန်ပစ္စည်း မတွေ့ပါ။</p>
            ) : (
              <div className="grid min-w-0 grid-cols-2 gap-2.5 sm:grid-cols-3">
                {filteredProducts.map((product) => {
                  const pvs = variants.filter((v) => v.product_id === product.id);
                  const selected = pvs.find((v) => v.id === selectedVariants[product.id]);
                  const price = selected?.price_mmk ?? product.price_mmk;
                  const stock = availableStock(product.id);
                  return (
                    <article key={product.id} className="min-w-0 max-w-full overflow-hidden rounded-2xl border border-[#e5d7c3] bg-white shadow-sm">
                      <button onClick={() => quickAdd(product)} className="block w-full text-left" aria-label={`${product.name_my} ထည့်ရန်`}>
                        {productImage(product.name_my, product.image_url)
                          ? <img src={productImage(product.name_my, product.image_url) || ""} alt={product.name_my} className="h-24 w-full bg-[#F7F1E8] object-cover" />
                          : <div className="flex h-24 items-center justify-center bg-[#F7F1E8] text-3xl">📦</div>}
                      </button>
                      <div className="min-w-0 space-y-1 p-2">
                        <h3 className="line-clamp-2 min-h-9 break-words text-[13px] font-bold leading-tight text-[#791E30]">{product.name_my}</h3>
                        <p className="break-words text-sm font-extrabold">{money(Number(price))}</p>
                        <p className="flex min-w-0 flex-wrap items-center gap-1 text-[11px] text-stone-500">
                          လက်ကျန် {num(stock)} {product.base_unit_label}
                          {stock > 0 && stock <= LOW_STOCK && <span className="rounded-full bg-amber-100 px-1.5 py-0.5 font-bold text-amber-800">နည်းနေပြီ</span>}
                          {stock <= 0 && <span className="rounded-full bg-red-100 px-1.5 py-0.5 font-bold text-red-700">ကုန်ပြီ</span>}
                        </p>
                        {pvs.length > 0 && (
                          <select value={selectedVariants[product.id] || ""}
                            onChange={(e) => setSelectedVariants({ ...selectedVariants, [product.id]: e.target.value })}
                            style={{ height: 36, padding: "0 6px" }}
                            className="h-9 w-full min-w-0 max-w-full truncate rounded-lg border text-sm">
                            <option value="">အမျိုးအစားရွေးပါ</option>
                            {pvs.map((v) => <option key={v.id} value={v.id}>{v.name_my}</option>)}
                          </select>
                        )}
                        <div className="min-w-0 space-y-1.5">
                          <span className="flex min-w-0 items-center gap-1">
                            <button type="button" onClick={() => stepQty(product, selected, -1)}
                              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border font-bold" aria-label="လျှော့ရန်">−</button>
                            <input type="number" inputMode="decimal"
                              min={selected?.is_custom ? product.custom_min_qty : 1}
                              step={selected?.is_custom ? product.custom_step_qty : 1}
                              value={quantities[product.id] ?? "1"}
                              onChange={(e) => setQuantities({ ...quantities, [product.id]: e.target.value })}
                              onBlur={(e) => {
                                const n = Number(e.target.value);
                                if (!Number.isFinite(n) || n <= 0)
                                  setQuantities((old) => ({ ...old, [product.id]: selected?.is_custom ? String(product.custom_min_qty || 1) : "1" }));
                              }}
                              style={{ height: 36, padding: "0 2px" }}
                              className="h-9 min-w-0 flex-1 rounded-lg border text-center text-sm" aria-label="အရေအတွက်" />
                            <button type="button" onClick={() => stepQty(product, selected, 1)}
                              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border font-bold" aria-label="တိုးရန်">+</button>
                          </span>
                          <button onClick={() => addToCart(product)} disabled={stock <= 0}
                            className="h-9 w-full whitespace-nowrap rounded-lg bg-[#791E30] px-2 text-sm font-bold text-white disabled:opacity-40">
                            {priceCheckMode ? "ဈေးကြည့်" : "ထည့်ရန်"}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
        </section>

        <section ref={cartRef} className="h-fit min-w-0 max-w-full space-y-3 overflow-x-clip rounded-2xl border border-[#B99558] bg-white p-3.5 shadow-sm lg:sticky lg:top-4">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <h2 className="shrink-0 font-extrabold text-[#791E30]">အရောင်းစာရင်း</h2>
            <span className="flex min-w-0 flex-wrap gap-1.5">
              <button onClick={holdBill} disabled={!cart.length} className="whitespace-nowrap rounded-full border border-[#B99558] px-2.5 py-1 text-[11px] font-bold text-[#791E30] disabled:opacity-40">ဆိုင်းထားရန်</button>
              <button onClick={() => setShowHolds(!showHolds)} className="whitespace-nowrap rounded-full bg-[#F7F1E8] px-2.5 py-1 text-[11px] font-bold">ဆိုင်းထား {holds.length}</button>
              <span className="whitespace-nowrap rounded-full bg-[#F7F1E8] px-2.5 py-1 text-[11px] font-bold">{cart.length} မျိုး</span>
            </span>
          </div>
          {showHolds && (
            <div className="space-y-1.5 rounded-xl bg-[#F7F1E8] p-2.5 text-sm">
              {holds.length === 0 ? <p className="text-stone-500">ဆိုင်းထားသော စာရင်း မရှိပါ။</p> :
                holds.map((h) => (
                  <div key={h.id} className="flex items-center justify-between gap-2">
                    <span className="min-w-0 flex-1 truncate">{h.name} · {h.cart.length} မျိုး · {h.at}</span>
                    <button onClick={() => recallHold(h)} className="shrink-0 whitespace-nowrap rounded-full bg-[#791E30] px-3 py-1 text-[11px] font-bold text-white">ပြန်ဖွင့်</button>
                    <button onClick={() => deleteHold(h.id)} className="shrink-0 whitespace-nowrap text-xs font-bold text-red-600">ဖျက်</button>
                  </div>
                ))}
            </div>
          )}

          {cart.length === 0 ? (
            <p className="rounded-xl bg-[#F7F1E8] p-5 text-center text-sm text-stone-500">ရောင်းချမည့် ပစ္စည်း မထည့်ရသေးပါ။ ပုံကို နှိပ်လျှင် တန်းထည့်ပါမည်။</p>
          ) : (
            <div className="max-h-[340px] min-w-0 space-y-2.5 overflow-x-clip overflow-y-auto">
              {cart.map((line) => {
                const p = productById.get(line.productId);
                const v = line.variantId ? variantById.get(line.variantId) : null;
                if (!p) return null;
                return (
                  <div key={line.key} className="min-w-0 border-b pb-2">
                    <div className="flex min-w-0 justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold">{p.name_my}</p>
                        {v && <p className="truncate text-xs text-stone-500">{v.name_my}</p>}
                      </div>
                      <button onClick={() => setCart(cart.filter((l) => l.key !== line.key))} className="h-fit shrink-0 whitespace-nowrap text-xs font-bold text-red-600">ဖယ်</button>
                    </div>
                    <div className="mt-1.5 flex min-w-0 flex-wrap items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-1">
                        <button onClick={() => stepLine(line, -1)} className="h-8 w-8 shrink-0 rounded-full border font-bold" aria-label="လျှော့ရန်">−</button>
                        <input type="number" value={line.quantity}
                          onChange={(e) => setLineQty(line, e.target.value)}
                          className="w-14 min-w-0 shrink rounded-lg border p-1.5 text-center text-sm sm:w-16" aria-label="အရေအတွက်" />
                        <button onClick={() => stepLine(line, 1)} className="h-8 w-8 shrink-0 rounded-full border font-bold" aria-label="တိုးရန်">+</button>
                      </span>
                      <p className="min-w-0 break-words text-right text-sm font-bold">{money(linePrice(line) * line.quantity)}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="min-w-0 space-y-2 border-t pt-3">
            <div className="flex min-w-0 gap-1.5">
              <input value={lookup} onChange={(e) => setLookup(e.target.value)}
                placeholder="ဝယ်သူကုဒ် / ဖုန်း ရှာရန်" className={`${inputCls} min-w-0 flex-1`} />
              <button onClick={() => void lookupCustomer()} className="shrink-0 rounded-lg border border-[#B99558] px-3 text-xs font-bold text-[#791E30]">ရှာရန်</button>
            </div>
            {customerInfo && <p className="break-words text-xs text-stone-600">{customerInfo}</p>}
            <div className="grid min-w-0 grid-cols-2 gap-2">
              <label className="min-w-0 space-y-1 text-xs"><span>ဝယ်သူအမည်</span>
                <input value={customerName} onChange={(e) => setCustomerName(e.target.value)} className={inputCls} /></label>
              <label className="min-w-0 space-y-1 text-xs"><span>ဖုန်းနံပါတ်</span>
                <input value={phone} onChange={(e) => setPhone(e.target.value)} className={inputCls} /></label>
            </div>
            <div className="grid min-w-0 grid-cols-4 gap-1.5">
              {["cash", "bank_transfer", "split", "credit"].map((m) => (
                <button key={m} onClick={() => setPaymentMethod(m)}
                  className={`min-w-0 truncate whitespace-nowrap rounded-full px-0.5 py-2 text-[11px] font-bold sm:text-xs ${paymentMethod === m ? "bg-[#791E30] text-white" : "border border-[#d9c9b3] text-[#791E30]"}`}>
                  {PAY_LABEL[m]}
                </button>
              ))}
            </div>
            {paymentMethod === "cash" && (
              <div className="space-y-1.5">
                <input type="number" value={tendered} onChange={(e) => setTendered(e.target.value)}
                  placeholder="လက်ခံငွေ" className={inputCls} />
                <div className="flex flex-wrap gap-1.5">
                  <button onClick={() => setTendered(String(grand))} className={chipCls(false)}>အတိအကျ</button>
                  {[1000, 5000, 10000, 20000, 50000, 100000].map((amt) => (
                    <button key={amt} onClick={() => setTendered(String(amt))} className={chipCls(false)}>{amt.toLocaleString()}</button>
                  ))}
                </div>
                {tenderedNum > 0 && <p className="text-sm font-bold text-green-700">ပြန်အမ်းငွေ {money(change)}</p>}
              </div>
            )}
            {paymentMethod === "bank_transfer" && (
              <input value={reference} onChange={(e) => setReference(e.target.value)}
                placeholder="ငွေလွှဲ ပြေစာနံပါတ်" className={inputCls} />
            )}
            {paymentMethod === "split" && (
              <div className="space-y-2">
                <div className="grid min-w-0 grid-cols-2 gap-2">
                  <input type="number" value={splitCash} onChange={(e) => setSplitCash(e.target.value)} placeholder="ငွေသား" className={inputCls} />
                  <input type="number" value={splitTransfer} onChange={(e) => setSplitTransfer(e.target.value)} placeholder="ငွေလွှဲ" className={inputCls} />
                </div>
                <input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="ငွေလွှဲ ပြေစာနံပါတ်" className={inputCls} />
                <p className={`text-xs font-bold ${Math.abs(splitTotal - grand) <= 0.01 ? "text-green-700" : "text-red-600"}`}>
                  စုစုပေါင်း {money(splitTotal)} / ကျသင့် {money(grand)}
                </p>
              </div>
            )}
            {paymentMethod === "credit" && (
              <div className="space-y-1.5">
                <input type="number" value={creditPaid} onChange={(e) => setCreditPaid(e.target.value)}
                  placeholder="ယခု ပေးချေငွေ" className={inputCls} />
                <p className="text-sm font-bold text-red-700">အကြွေးကျန် {money(due)}</p>
              </div>
            )}
            <div className="flex min-w-0 gap-1.5">
              <select value={discountType} onChange={(e) => setDiscountType(e.target.value as "amount" | "percent")}
                className="w-auto min-w-0 max-w-[55%] shrink rounded-lg border border-[#d9c9b3] p-2.5 text-sm" aria-label="လျှော့ဈေး အမျိုးအစား">
                <option value="amount">လျှော့ဈေး ကျပ်</option>
                <option value="percent">လျှော့ဈေး %</option>
              </select>
              <input type="number" min="0" value={discountValue} onChange={(e) => setDiscountValue(e.target.value)}
                placeholder="၀" className={`${inputCls} min-w-0 flex-1`} />
            </div>
          </div>

          <div className="min-w-0 space-y-1 border-t pt-3 text-sm">
            <div className="flex min-w-0 justify-between gap-2"><span>စုစုပေါင်း</span><span>{money(subtotal)}</span></div>
            {discount > 0 && <div className="flex min-w-0 justify-between gap-2 text-green-700"><span>လျှော့ဈေး</span><span>-{money(discount)}</span></div>}
            <div className="flex min-w-0 justify-between gap-2 text-base font-extrabold text-[#791E30]">
              <span className="min-w-0">ကျသင့်ငွေ</span><span className="shrink-0 text-right">{money(grand)}</span>
            </div>
          </div>

          <button onClick={() => void completeSale()} disabled={saving || cart.length === 0}
            className="w-full max-w-full whitespace-normal rounded-xl bg-[#791E30] px-4 py-3.5 font-extrabold text-white disabled:opacity-40">
            {saving ? "သိမ်းဆည်းနေသည်..." : "အရောင်းအတည်ပြုမည်"}
          </button>
          <button onClick={() => { if (cart.length && !confirm("အရောင်းစာရင်းကို ရှင်းမှာ သေချာပါသလား။")) return; setCart([]); setMessage(""); }}
            disabled={saving || cart.length === 0}
            className="w-full max-w-full whitespace-normal rounded-xl border border-stone-300 px-4 py-2 text-sm disabled:opacity-40">
            စာရင်းရှင်းမည်
          </button>
        </section>
      </div>

      {cart.length > 0 && (
        <button onClick={() => cartRef.current?.scrollIntoView({ behavior: "smooth" })}
          className="fixed inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-40 flex max-w-[calc(100vw-24px)] items-center justify-between gap-2 overflow-hidden rounded-full bg-[#541522] px-4 py-3.5 font-bold text-white shadow-xl lg:hidden">
          <span className="min-w-0 truncate">စာရင်း {num(cartCount)} ခု</span>
          <span className="min-w-0 truncate text-right text-[#e2c17d]">{money(grand)} · ကြည့်ရန် ↑</span>
        </button>
      )}
    </main>
  );
}
