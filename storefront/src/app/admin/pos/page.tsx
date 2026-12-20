"use client";

import OwlLoader from "@/components/owl-loader";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";

type Product = {
  id: string;
  name_my: string;
  sku: string | null;
  price_mmk: number;
  cost_price_mmk: number;
  stock_qty: number;
  unit_label: string;
  base_unit_label: string;
  image_url: string | null;
  is_active: boolean;
  allow_custom_quantity: boolean;
  custom_min_qty: number;
  custom_max_qty: number;
  custom_step_qty: number;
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
};

type CartItem = {
  key: string;
  product: Product;
  variant: Variant | null;
  quantity: number;
};

const money = (n: number) =>
  `${Number(n || 0).toLocaleString("en-US")} ကျပ်`;

const number = (n: number) =>
  Number(n || 0).toLocaleString("en-US", {
    maximumFractionDigits: 3,
  });

export default function AdminPOSPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>({});
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [search, setSearch] = useState("");
  const [customerName, setCustomerName] = useState("ဆိုင်လာဝယ်သူ");
  const [phone, setPhone] = useState("-");
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [successOrder, setSuccessOrder] = useState("");

  const loadProducts = useCallback(async () => {
    const [p, v] = await Promise.all([
      supabase.from("products").select(
        "id,name_my,sku,price_mmk,cost_price_mmk,stock_qty,unit_label,base_unit_label,image_url,is_active,allow_custom_quantity,custom_min_qty,custom_max_qty,custom_step_qty"
      ).eq("is_active", true).order("name_my"),
      supabase.from("product_variants").select(
        "id,product_id,name_my,unit_label,conversion_qty,price_mmk,cost_price_mmk,is_custom,is_active"
      ).eq("is_active", true).order("sort_order"),
    ]);

    if (p.error) setMessage(p.error.message);
    else setProducts((p.data || []) as Product[]);

    if (v.error) setMessage(v.error.message);
    else setVariants((v.data || []) as Variant[]);

    setLoading(false);
  }, []);

  useEffect(() => {
    void loadProducts();

    const channel = supabase
      .channel("pyinsara-pos-stock")
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "products",
      }, () => void loadProducts())
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "product_variants",
      }, () => void loadProducts())
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [loadProducts]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter(p =>
      `${p.name_my} ${p.sku || ""}`.toLowerCase().includes(q)
    );
  }, [products, search]);

  const total = cart.reduce((sum, item) => {
    const price = Number(item.variant?.price_mmk ?? item.product.price_mmk);
    return sum + price * item.quantity;
  }, 0);

  function getBaseQuantity(item: CartItem) {
    if (!item.variant) return item.quantity;
    return item.variant.is_custom
      ? item.quantity
      : item.quantity * Number(item.variant.conversion_qty);
  }

  function availableStock(productId: string) {
    const product = products.find(p => p.id === productId);
    if (!product) return 0;

    const used = cart
      .filter(item => item.product.id === productId)
      .reduce((sum, item) => sum + getBaseQuantity(item), 0);

    return Math.max(0, Number(product.stock_qty) - used);
  }

  function addToCart(product: Product) {
    setMessage("");

    const productVariants = variants.filter(v => v.product_id === product.id);
    const variantId = selectedVariants[product.id] || "";
    const variant = productVariants.length
      ? productVariants.find(v => v.id === variantId) || null
      : null;

    if (productVariants.length && !variant) {
      setMessage(`${product.name_my} အတွက် Variant ရွေးချယ်ပါ။`);
      return;
    }

    const qty = Number(quantities[product.id] || 1);

    if (!Number.isFinite(qty) || qty <= 0) {
      setMessage("အရေအတွက် မှန်ကန်စွာ ဖြည့်ပါ။");
      return;
    }

    if (variant?.is_custom) {
      if (
        !product.allow_custom_quantity ||
        qty < Number(product.custom_min_qty) ||
        qty > Number(product.custom_max_qty) ||
        Number(product.custom_step_qty) <= 0 ||
        Math.abs(
          (qty - Number(product.custom_min_qty)) /
          Number(product.custom_step_qty) -
          Math.round(
            (qty - Number(product.custom_min_qty)) /
            Number(product.custom_step_qty)
          )
        ) > 0.000001
      ) {
        setMessage("စိတ်ကြိုက်အလေးချိန် ပမာဏကို စစ်ဆေးပါ။");
        return;
      }
    } else if (!Number.isInteger(qty)) {
      setMessage("အရေအတွက်ကို ကိန်းပြည့်သာ ထည့်ပါ။");
      return;
    }

    const baseQty = variant
      ? variant.is_custom
        ? qty
        : qty * Number(variant.conversion_qty)
      : qty;

    if (baseQty > availableStock(product.id)) {
      setMessage(
        `Stock မလုံလောက်ပါ။ ${product.name_my} လက်ကျန် ${number(availableStock(product.id))} ${product.base_unit_label} သာရှိသည်။`
      );
      return;
    }

    const key = `${product.id}:${variant?.id || "base"}`;

    setCart(old => {
      const existing = old.find(item => item.key === key);
      if (existing) {
        return old.map(item =>
          item.key === key
            ? { ...item, quantity: item.quantity + qty }
            : item
        );
      }
      return [...old, { key, product, variant, quantity: qty }];
    });

    setQuantities(old => ({ ...old, [product.id]: "1" }));
  }

  function changeCartQuantity(key: string, value: string) {
    const qty = Number(value);
    const item = cart.find(i => i.key === key);
    if (!item || !Number.isFinite(qty) || qty <= 0) return;

    if (item.variant?.is_custom) {
      const p = item.product;
      if (
        qty < Number(p.custom_min_qty) ||
        qty > Number(p.custom_max_qty) ||
        Math.abs(
          (qty - Number(p.custom_min_qty)) /
          Number(p.custom_step_qty) -
          Math.round(
            (qty - Number(p.custom_min_qty)) /
            Number(p.custom_step_qty)
          )
        ) > 0.000001
      ) return;
    } else if (!Number.isInteger(qty)) {
      return;
    }

    const otherUsed = cart
      .filter(i => i.product.id === item.product.id && i.key !== key)
      .reduce((sum, i) => sum + getBaseQuantity(i), 0);

    const baseQty = item.variant
      ? item.variant.is_custom
        ? qty
        : qty * Number(item.variant.conversion_qty)
      : qty;

    if (baseQty + otherUsed > Number(item.product.stock_qty)) {
      setMessage("လက်ကျန် Stock ထက် မကျော်နိုင်ပါ။");
      return;
    }

    setMessage("");
    setCart(old => old.map(i =>
      i.key === key ? { ...i, quantity: qty } : i
    ));
  }

  async function completeSale() {
    if (saving || cart.length === 0) return;

    if (!customerName.trim() || !phone.trim()) {
      setMessage("ဝယ်သူအမည်နှင့် ဖုန်းနံပါတ် ဖြည့်ပါ။");
      return;
    }

    setSaving(true);
    setMessage("");
    setSuccessOrder("");

    const p_items = cart.map(item => ({
      product_id: item.product.id,
      variant_id: item.variant?.id || null,
      quantity: item.quantity,
    }));

    const { data, error } = await supabase.rpc(
      "pyinsara_pos_create_sale",
      {
        p_items,
        p_customer_name: customerName.trim(),
        p_phone: phone.trim(),
        p_delivery_address: "ဆိုင်တွင်ဝယ်ယူ",
        p_payment_method: paymentMethod,
      }
    );

    if (error) {
      setMessage(`အရောင်းမအောင်မြင်ပါ။ ${error.message}`);
      setSaving(false);
      return;
    }

    const orderId = data as string;
    const { data: order } = await supabase
      .from("orders")
      .select("order_number")
      .eq("id", orderId)
      .maybeSingle();

    setSuccessOrder(order?.order_number || orderId);
    setCart([]);
    setCustomerName("ဆိုင်လာဝယ်သူ");
    setPhone("-");
    await loadProducts();
    setSaving(false);
  }

  return (
    <main className="mx-auto max-w-7xl space-y-5 p-4 text-[#302326]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#791E30]">
            ဆိုင်အရောင်း POS
          </h1>
          <p className="text-sm text-stone-500">
            ဆိုင်တွင် တိုက်ရိုက်ရောင်းချခြင်း · Stock အလိုအလျောက်လျှော့မည်
          </p>
        </div>
        <a href="/admin" className="rounded-xl border border-[#B99558] bg-white px-4 py-2 text-sm font-bold">
          ← Admin Dashboard
        </a>
      </div>

      {message && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {message}
        </div>
      )}

      {successOrder && (
        <section className="rounded-2xl border border-green-300 bg-green-50 p-4">
          <p className="font-bold text-green-800">အရောင်းအောင်မြင်ပါပြီ။</p>
          <p className="mt-1 text-sm">အမှာစာနံပါတ် - {successOrder}</p>
          <p className="mt-1 text-sm">ငွေလက်ခံပြီး · Stock လျှော့ပြီးပါပြီ။</p>
          <button
            onClick={() => setSuccessOrder("")}
            className="mt-3 rounded-lg bg-green-700 px-4 py-2 text-sm font-bold text-white"
          >
            ဆက်လက်ရောင်းချမည်
          </button>
        </section>
      )}

      <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <section className="space-y-4">
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="ကုန်ပစ္စည်းအမည် / SKU ရှာရန်..."
            className="w-full rounded-xl border border-[#d9c9b3] bg-white p-3 outline-none focus:border-[#791E30]"
          />

          {loading ? (
            <OwlLoader className="!min-h-[180px]" />
          ) : filteredProducts.length === 0 ? (
            <p className="rounded-xl bg-white p-8 text-center text-stone-500">
              ကုန်ပစ္စည်း မတွေ့ပါ။
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {filteredProducts.map(product => {
                const productVariants = variants.filter(
                  v => v.product_id === product.id
                );
                const selectedVariant = productVariants.find(
                  v => v.id === selectedVariants[product.id]
                );
                const price = selectedVariant?.price_mmk ?? product.price_mmk;
                const stock = availableStock(product.id);

                return (
                  <article
                    key={product.id}
                    className="overflow-hidden rounded-2xl border border-[#e5d7c3] bg-white shadow-sm"
                  >
                    {product.image_url ? (
                      <img
                        src={product.image_url}
                        alt={product.name_my}
                        className="h-32 w-full bg-[#F7F1E8] object-cover"
                      />
                    ) : (
                      <div className="flex h-32 items-center justify-center bg-[#F7F1E8] text-4xl">
                        📦
                      </div>
                    )}

                    <div className="space-y-2 p-3">
                      <h3 className="line-clamp-2 min-h-10 text-sm font-bold text-[#791E30]">
                        {product.name_my}
                      </h3>
                      <p className="text-sm font-extrabold">{money(price)}</p>
                      <p className="text-xs text-stone-500">
                        လက်ကျန် {number(stock)} {product.base_unit_label}
                      </p>

                      {productVariants.length > 0 && (
                        <select
                          value={selectedVariants[product.id] || ""}
                          onChange={e => setSelectedVariants(old => ({
                            ...old,
                            [product.id]: e.target.value,
                          }))}
                          className="w-full rounded-lg border p-2 text-xs"
                        >
                          <option value="">Variant ရွေးပါ</option>
                          {productVariants.map(v => (
                            <option key={v.id} value={v.id}>
                              {v.name_my} · {money(v.price_mmk)}
                            </option>
                          ))}
                        </select>
                      )}

                      <input
                        type="number"
                        min={selectedVariant?.is_custom ? product.custom_min_qty : 1}
                        max={selectedVariant?.is_custom ? product.custom_max_qty : 10000}
                        step={selectedVariant?.is_custom ? product.custom_step_qty : 1}
                        value={quantities[product.id] || "1"}
                        onChange={e => setQuantities(old => ({
                          ...old,
                          [product.id]: e.target.value,
                        }))}
                        className="w-full rounded-lg border p-2 text-sm"
                        aria-label="အရေအတွက်"
                      />

                      <button
                        onClick={() => addToCart(product)}
                        disabled={stock <= 0}
                        className="w-full rounded-lg bg-[#791E30] px-2 py-2 text-sm font-bold text-white disabled:opacity-40"
                      >
                        {stock <= 0 ? "Stock ကုန်နေပါပြီ" : "ထည့်မည် +"}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <section className="h-fit space-y-4 rounded-2xl border border-[#B99558] bg-white p-4 shadow-sm lg:sticky lg:top-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-extrabold text-[#791E30]">
              အရောင်းစာရင်း
            </h2>
            <span className="rounded-full bg-[#F7F1E8] px-3 py-1 text-xs font-bold">
              {cart.length} မျိုး
            </span>
          </div>

          {cart.length === 0 ? (
            <p className="rounded-xl bg-[#F7F1E8] p-6 text-center text-sm text-stone-500">
              ရောင်းချမည့် ကုန်ပစ္စည်း မထည့်ရသေးပါ။
            </p>
          ) : (
            <div className="max-h-[380px] space-y-3 overflow-y-auto">
              {cart.map(item => {
                const price = Number(
                  item.variant?.price_mmk ?? item.product.price_mmk
                );
                return (
                  <div key={item.key} className="border-b pb-3">
                    <div className="flex justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-bold">{item.product.name_my}</p>
                        {item.variant && (
                          <p className="text-xs text-stone-500">
                            {item.variant.name_my}
                          </p>
                        )}
                      </div>
                      <button
                        onClick={() => setCart(old => old.filter(i => i.key !== item.key))}
                        className="h-fit text-sm font-bold text-red-600"
                      >
                        ဖယ်
                      </button>
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-2">
                      <input
                        type="number"
                        min={item.variant?.is_custom ? item.product.custom_min_qty : 1}
                        step={item.variant?.is_custom ? item.product.custom_step_qty : 1}
                        value={item.quantity}
                        onChange={e => changeCartQuantity(item.key, e.target.value)}
                        className="w-24 rounded-lg border p-2 text-sm"
                      />
                      <p className="text-sm font-bold">{money(price * item.quantity)}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="space-y-3 border-t pt-3">
            <label className="block space-y-1 text-sm">
              <span>ဝယ်သူအမည်</span>
              <input
                value={customerName}
                onChange={e => setCustomerName(e.target.value)}
                className="w-full rounded-lg border p-3"
              />
            </label>

            <label className="block space-y-1 text-sm">
              <span>ဖုန်းနံပါတ်</span>
              <input
                value={phone}
                onChange={e => setPhone(e.target.value)}
                className="w-full rounded-lg border p-3"
              />
            </label>

            <label className="block space-y-1 text-sm">
              <span>ငွေပေးချေမှု</span>
              <select
                value={paymentMethod}
                onChange={e => setPaymentMethod(e.target.value)}
                className="w-full rounded-lg border p-3"
              >
                <option value="cash">ငွေသား</option>
                <option value="bank_transfer">ငွေလွှဲပြေစာ</option>
              </select>
            </label>
          </div>

          <div className="flex items-center justify-between border-t pt-3">
            <span className="font-bold">စုစုပေါင်း</span>
            <span className="text-xl font-extrabold text-[#791E30]">
              {money(total)}
            </span>
          </div>

          <button
            onClick={() => void completeSale()}
            disabled={saving || cart.length === 0}
            className="w-full rounded-xl bg-[#791E30] px-4 py-4 font-extrabold text-white disabled:opacity-40"
          >
            {saving ? "အရောင်းသိမ်းဆည်းနေသည်..." : "အရောင်းအတည်ပြုမည် · ငွေလက်ခံပြီး"}
          </button>

          <button
            onClick={() => {
              if (cart.length && !confirm("အရောင်းစာရင်းကို ရှင်းမှာ သေချာပါသလား။")) return;
              setCart([]);
              setMessage("");
            }}
            disabled={saving || cart.length === 0}
            className="w-full rounded-xl border border-stone-300 px-4 py-2 text-sm disabled:opacity-40"
          >
            စာရင်းရှင်းမည်
          </button>

          <p className="text-center text-xs text-stone-500">
            အတည်ပြုပြီးသည်နှင့် အမှာစာကို Confirmed + Paid အဖြစ် သိမ်းဆည်းပြီး Stock အလိုအလျောက်လျှော့မည်။
          </p>
        </section>
      </div>
    </main>
  );
}
