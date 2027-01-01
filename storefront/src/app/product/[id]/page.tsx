"use client";

import OwlLoader from "@/components/owl-loader";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { productImage } from "@/lib/product-image";

type Product = {
  id: string;
  name_my: string;
  description_my: string | null;
  image_url: string | null;
  stock_qty: number;
  base_unit_label: string | null;
  allow_custom_quantity: boolean;
  custom_min_qty: number | null;
  custom_max_qty: number | null;
  custom_step_qty: number | null;
};

type Variant = {
  id: string;
  name_my: string;
  unit_label: string;
  conversion_qty: number;
  price_mmk: number;
  is_custom: boolean;
};

type CartItem = {
  product_id: string;
  product_name_my: string;
  variant_id: string;
  variant_label: string;
  quantity: number;
  unit_price_mmk: number;
  base_quantity: number;
  base_unit_label: string;
  image_url: string | null;
  is_custom: boolean;
};

const money = (value: number) =>
  new Intl.NumberFormat("en-US").format(value);

export default function ProductPage() {
  const params = useParams<{ id: string }>();
  const productId = String(params?.id ?? "");

  const [product, setProduct] = useState<Product | null>(null);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [selected, setSelected] = useState<Variant | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!productId) return;

    let active = true;

    async function loadProduct() {
      setLoading(true);

      const [p, v] = await Promise.all([
        supabase
          .from("products")
          .select(
            "id,name_my,description_my,image_url,stock_qty,base_unit_label,allow_custom_quantity,custom_min_qty,custom_max_qty,custom_step_qty"
          )
          .eq("id", productId)
          .eq("is_active", true)
          .single(),

        supabase
          .from("product_variants")
          .select("id,name_my,unit_label,conversion_qty,price_mmk,is_custom")
          .eq("product_id", productId)
          .eq("is_active", true)
          .order("sort_order"),
      ]);

      if (!active) return;

      if (p.data) setProduct(p.data);

      if (v.data && v.data.length > 0) {
        setVariants(v.data);
        setSelected(v.data[0]);
        setQuantity(
          v.data[0].is_custom && p.data
            ? Number(p.data.custom_min_qty ?? 1)
            : 1
        );
      }

      setLoading(false);
    }

    loadProduct();

    return () => {
      active = false;
    };
  }, [productId]);

  function addToCart() {
    if (!product || !selected) return;
    if (Number(product.stock_qty || 0) <= 0) {
      setMessage("လက်ရှိ ပစ္စည်းပြတ်နေပါသည်။ Stock ပြန်ဝင်လာမှ ဝယ်ယူနိုင်ပါမည်။");
      return;
    }

    const qty = Number(quantity);

    if (!Number.isFinite(qty) || qty <= 0) {
      setMessage("အရေအတွက် မှန်ကန်စွာ ထည့်ပါ။");
      return;
    }

    if (selected.is_custom) {
      const min = Number(product.custom_min_qty ?? 0);
      const max = Number(product.custom_max_qty ?? Infinity);
      const step = Number(product.custom_step_qty || 0.1);
      const steps = (qty - min) / step;

      if (
        qty < min ||
        qty > max ||
        Math.abs(steps - Math.round(steps)) > 1e-6
      ) {
        setMessage("သတ်မှတ်ထားသော အလေးချိန်အတိုင်း ထည့်ပါ။");
        return;
      }
    } else if (!Number.isInteger(qty)) {
      setMessage("အရေအတွက်ကို ကိန်းပြည့်ထည့်ပါ။");
      return;
    }

    const baseQty = selected.is_custom
      ? qty
      : qty * Number(selected.conversion_qty);

    if (baseQty > Number(product.stock_qty)) {
      setMessage("လက်ကျန်ပစ္စည်း မလုံလောက်ပါ။");
      return;
    }

    const item: CartItem = {
      product_id: product.id,
      product_name_my: product.name_my,
      variant_id: selected.id,
      variant_label: selected.name_my,
      quantity: qty,
      unit_price_mmk: Number(selected.price_mmk),
      base_quantity: baseQty,
      base_unit_label: product.base_unit_label || "ခု",
      image_url: productImage(product.name_my, product.image_url),
      is_custom: selected.is_custom,
    };

    try {
      const saved = localStorage.getItem("pyinsara-cart");
      const cart: CartItem[] = saved ? JSON.parse(saved) : [];

      const index = cart.findIndex(
        (x) =>
          x.product_id === item.product_id &&
          x.variant_id === item.variant_id
      );

      if (index >= 0) {
        cart[index].quantity = Number(
          (cart[index].quantity + item.quantity).toFixed(6)
        );
        cart[index].base_quantity = Number(
          (cart[index].base_quantity + item.base_quantity).toFixed(6)
        );
      } else {
        cart.push(item);
      }

      localStorage.setItem("pyinsara-cart", JSON.stringify(cart));
      setMessage("✓ ဈေးခြင်းထဲ ထည့်ပြီးပါပြီ။");
    } catch {
      setMessage("ဈေးခြင်းထဲ ထည့်ရာတွင် အမှားဖြစ်နေပါသည်။");
    }
  }

  const total = Number(quantity) * Number(selected?.price_mmk || 0);
  const availableStock = Number(product?.stock_qty || 0);

  if (loading) {
    return (
      <OwlLoader className="min-h-[65vh] bg-[#faf8f3]" />
    );
  }

  if (!product) {
    return (
      <main className="min-h-[65vh] bg-[#faf8f3] px-4 py-20 text-center">
        <div className="text-6xl text-[#b18a4c]">✧</div>
        <h1 className="mt-5 text-2xl font-black text-[#791e30]">
          ကုန်ပစ္စည်း မတွေ့ပါ။
        </h1>
        <Link href="/products" className="mt-6 inline-block rounded-xl bg-[#791e30] px-6 py-3 font-bold text-white">
          ပစ္စည်းများသို့ ပြန်သွားရန်
        </Link>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#faf8f3] text-[#392b2d] pb-28">
      <div className="bg-[#4c101f] text-center text-[10px] tracking-widest text-[#efd49a] py-2">
        ✦ PYINSARA PREMIUM COLLECTION ✦
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-5">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#947d68] mb-6">
          <Link href="/" className="hover:text-[#791e30]">ပင်မ</Link>
          <span>/</span>
          <Link href="/products" className="hover:text-[#791e30]">ပစ္စည်းများ</Link>
          <span>/</span>
          <span className="font-bold text-[#791e30]">{product.name_my}</span>
        </div>

        <div className="grid lg:grid-cols-2 gap-6 lg:gap-12 items-start">
          <section>
            <div className="relative aspect-square overflow-hidden rounded-[2rem] border border-[#e9dfd0] bg-white shadow-sm">
              {productImage(product.name_my, product.image_url) ? (
                <Image
                  src={productImage(product.name_my, product.image_url) || ""}
                  alt={product.name_my}
                  fill
                  unoptimized
                  priority
                  className={`object-contain p-5 sm:p-10 ${availableStock <= 0 ? "opacity-55 grayscale-[20%]" : ""}`}
                  sizes="(max-width: 1024px) 100vw, 50vw"
                />
              ) : (
                <div className="flex h-full flex-col items-center justify-center text-[#b18a4c]">
                  <span className="text-8xl">✦</span>
                  <span className="mt-4 text-sm font-bold">ကုန်ပစ္စည်းပုံ မရှိသေးပါ</span>
                </div>
              )}
              <div className="absolute top-5 left-5 rounded-full bg-[#791e30] px-4 py-2 text-[10px] font-black tracking-widest text-[#f0d18d] shadow-lg">
                PYINSARA
              </div>
              {availableStock <= 0 && <div className="absolute inset-x-0 bottom-0 bg-[#302326]/75 px-4 py-3 text-center text-sm font-black tracking-wide text-white">ပစ္စည်းပြတ်နေသည် · OUT OF STOCK</div>}
              <div className="absolute bottom-5 right-5 rounded-full bg-white/90 px-4 py-2 text-[10px] font-bold text-[#791e30] shadow">
                ✦ ထွန်းအမှုန့်စုံ
              </div>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-3">
              {[
                ["✦", "အရည်အသွေး"],
                ["♧", "ယုံကြည်စိတ်ချမှု"],
                ["◇", "အဆင်ပြေစွာဝယ်ယူ"],
              ].map(([icon, label]) => (
                <div key={label} className="rounded-2xl border border-[#e9dfd0] bg-white p-3 text-center">
                  <div className="text-xl text-[#a77e40]">{icon}</div>
                  <div className="mt-1 text-[10px] font-bold text-[#705b4c]">{label}</div>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-[2rem] border border-[#e9dfd0] bg-white p-5 sm:p-8 shadow-sm">
            <div className="text-[10px] font-black tracking-[.3em] text-[#b18a4c]">
              PRODUCT DETAILS
            </div>

            <h1 className="mt-3 text-3xl sm:text-4xl font-black leading-relaxed text-[#641a2a]">
              {product.name_my}
            </h1>

            {product.description_my && (
              <p className="mt-4 whitespace-pre-line text-sm leading-7 text-[#77675d]">
                {product.description_my}
              </p>
            )}

            <div className="mt-6 rounded-2xl bg-[#faf6ed] border border-[#eee2cd] p-4 flex items-center justify-between gap-3">
              <div>
                <div className="text-[10px] text-[#947d68]">AVAILABLE STOCK</div>
                <div className="mt-1 font-bold text-[#5b4542]">လက်ကျန်ပစ္စည်း</div>
              </div>
              <div className="text-right">
                <div className={`text-xl font-black ${availableStock > 0 ? "text-[#791e30]" : "text-gray-500"}`}>
                  {availableStock > 0 ? money(availableStock) : "လက်ကျန်မရှိ"}
                </div>
                <div className="text-xs text-[#947d68]">{availableStock > 0 ? (product.base_unit_label || "ခု") : "Out of Stock"}</div>
              </div>
            </div>

            <div className="mt-8">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-black text-[#641a2a]">အလေးချိန် / အမျိုးအစား</h2>
                <span className="text-[10px] text-[#a17b46]">ရွေးချယ်ပါ</span>
              </div>

              {variants.length === 0 ? (
                <p className="mt-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">
                  ရွေးချယ်နိုင်သော အမျိုးအစား မရှိသေးပါ။
                </p>
              ) : (
                <div className="mt-4 grid grid-cols-2 gap-3">
                  {variants.map((variant) => {
                    const active = selected?.id === variant.id;
                    return (
                      <button
                        key={variant.id}
                        type="button"
                        disabled={availableStock <= 0}
                        onClick={() => {
                          setSelected(variant);
                          setQuantity(
                            variant.is_custom
                              ? Number(product.custom_min_qty ?? 1)
                              : 1
                          );
                          setMessage("");
                        }}
                        className={`relative rounded-2xl border-2 p-4 text-left transition ${
                          active
                            ? "border-[#791e30] bg-[#fff8ec] shadow-md"
                            : "border-[#eee5d8] bg-white hover:border-[#c5a15e]"
                        } ${availableStock <= 0 ? "cursor-not-allowed opacity-50" : ""}`}
                      >
                        {active && (
                          <span className="absolute top-2 right-2 text-[#791e30] font-black">✓</span>
                        )}
                        <div className={`font-black text-sm pr-4 ${active ? "text-[#791e30]" : "text-[#55433f]"}`}>
                          {variant.name_my}
                        </div>
                        <div className="mt-3 text-sm font-black text-[#a17b46]">
                          {money(Number(variant.price_mmk))} ကျပ်
                        </div>
                        {variant.is_custom && (
                          <div className="mt-2 text-[10px] text-[#927653]">စိတ်ကြိုက်အလေးချိန်</div>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="mt-8">
              <label className="block font-black text-[#641a2a]">
                {selected?.is_custom ? "စိတ်ကြိုက်အလေးချိန်" : "ဝယ်ယူမည့် အရေအတွက်"}
              </label>
              <div className="mt-3 flex items-center gap-3">
                <button
                  type="button"
                  disabled={availableStock <= 0}
                  onClick={() => {
                    const step = selected?.is_custom
                      ? Number(product.custom_step_qty || 0.1)
                      : 1;
                    const min = selected?.is_custom
                      ? Number(product.custom_min_qty || step)
                      : 1;
                    setQuantity(Math.max(min, Number((quantity - step).toFixed(6))));
                    setMessage("");
                  }}
                  className="h-12 w-12 shrink-0 rounded-xl border border-[#e9dfd0] bg-[#faf6ed] text-xl font-black text-[#791e30]"
                >
                  −
                </button>
                <input
                  type="number"
                  disabled={availableStock <= 0}
                  min={selected?.is_custom ? product.custom_min_qty ?? 0 : 1}
                  max={selected?.is_custom ? product.custom_max_qty ?? 10000 : 10000}
                  step={selected?.is_custom ? product.custom_step_qty ?? 0.1 : 1}
                  value={Number.isFinite(quantity) ? quantity : ""}
                  onChange={(e) => {
                    setQuantity(Number(e.target.value));
                    setMessage("");
                  }}
                  className="h-12 min-w-0 flex-1 rounded-xl border border-[#e9dfd0] bg-[#fffdf9] px-4 text-center text-lg font-black text-[#641a2a] outline-none focus:border-[#a17b46]"
                />
                <button
                  type="button"
                  disabled={availableStock <= 0}
                  onClick={() => {
                    const step = selected?.is_custom
                      ? Number(product.custom_step_qty || 0.1)
                      : 1;
                    const max = selected?.is_custom
                      ? Number(product.custom_max_qty || 10000)
                      : 10000;
                    setQuantity(Math.min(max, Number((quantity + step).toFixed(6))));
                    setMessage("");
                  }}
                  className="h-12 w-12 shrink-0 rounded-xl border border-[#e9dfd0] bg-[#faf6ed] text-xl font-black text-[#791e30]"
                >
                  +
                </button>
              </div>

              {selected?.is_custom && (
                <p className="mt-2 text-xs leading-6 text-[#927653]">
                  အနည်းဆုံး {product.custom_min_qty}၊ အများဆုံး {product.custom_max_qty}၊
                  အဆင့် {product.custom_step_qty} {product.base_unit_label || "ပိဿာ"}
                </p>
              )}
            </div>

            <div className="mt-7 rounded-2xl bg-gradient-to-br from-[#4c101f] to-[#791e30] p-5 text-white shadow-lg">
              <div className="text-xs text-[#e8ce96]">TOTAL PRICE · ကျသင့်ငွေ</div>
              <div className="mt-2 text-3xl sm:text-4xl font-black text-[#f1d493]">
                {Number.isFinite(total) ? money(total) : "0"} <span className="text-base">ကျပ်</span>
              </div>
              <div className="mt-2 text-[10px] text-white/60">
                ပို့ဆောင်ခကို Checkout အဆင့်တွင် တွက်ချက်ပါမည်။
              </div>
            </div>

            {message && (
              <div className={`mt-4 rounded-xl p-4 text-sm font-bold ${
                message.startsWith("✓")
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-amber-50 text-[#8f1721]"
              }`}>
                {message}
              </div>
            )}

            <button
              type="button"
              onClick={addToCart}
              disabled={!selected || variants.length === 0 || availableStock <= 0}
              className="mt-6 w-full rounded-2xl bg-[#791e30] px-5 py-4 font-black text-[#f1d493] shadow-md transition hover:bg-[#541222] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {availableStock <= 0 ? "ပစ္စည်းပြတ်နေပါသည်" : "🛒 ဈေးခြင်းထဲ ထည့်မည်"}
            </button>

            <Link
              href="/cart"
              className="mt-3 block w-full rounded-2xl border-2 border-[#791e30] px-5 py-3.5 text-center font-black text-[#791e30] transition hover:bg-[#fff8ec]"
            >
              ဈေးခြင်းတောင်းသို့ သွားရန် →
            </Link>
          </section>
        </div>
      </div>
    </main>
  );
}
