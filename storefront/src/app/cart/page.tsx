"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type CartItem = {
  product_id: string;
  product_name_my: string;
  variant_id: string;
  variant_label: string;
  quantity: number;
  unit_price_mmk: number;
};

export default function CartPage() {
  const [items, setItems] = useState<CartItem[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("pyinsara-cart");
      if (saved) setItems(JSON.parse(saved));
    } catch {
      setItems([]);
    }
    setReady(true);
  }, []);

  function saveCart(next: CartItem[]) {
    setItems(next);
    localStorage.setItem("pyinsara-cart", JSON.stringify(next));
  }

  function changeQuantity(index: number, amount: number) {
    const next = [...items];
    const quantity = next[index].quantity + amount;

    if (quantity <= 0) {
      removeItem(index);
      return;
    }

    next[index] = { ...next[index], quantity };
    saveCart(next);
  }

  function removeItem(index: number) {
    saveCart(items.filter((_, i) => i !== index));
  }

  const subtotal = items.reduce(
    (sum, item) => sum + item.quantity * item.unit_price_mmk,
    0
  );

  const money = (value: number) =>
    new Intl.NumberFormat("en-US").format(value) + " ကျပ်";

  if (!ready) {
    return <main className="p-12 text-center">ဖွင့်နေပါသည်...</main>;
  }

  return (
    <main className="min-h-[70vh] bg-[#fff8eb] px-4 py-10">
      <div className="mx-auto max-w-5xl">
        <div className="mb-8 text-center">
          <p className="text-sm font-bold tracking-widest text-amber-700">
            PYINSARA SHOPPING CART
          </p>
          <h1 className="mt-2 text-3xl font-extrabold text-[#8f1721]">
            🛒 ဈေးခြင်းတောင်း
          </h1>
          <div className="mx-auto mt-3 h-1 w-20 rounded-full bg-amber-400" />
        </div>

        {items.length === 0 ? (
          <section className="rounded-3xl border border-amber-200 bg-white p-10 text-center shadow-sm">
            <div className="text-6xl">🛍️</div>
            <h2 className="mt-5 text-xl font-bold text-[#8f1721]">
              ဈေးခြင်းတောင်းထဲတွင် ပစ္စည်းမရှိသေးပါ။
            </h2>
            <p className="mt-2 text-sm text-stone-500">
              ပစ္စည်းများကို ရွေးချယ်ပြီး ဈေးဝယ်နိုင်ပါပြီ။
            </p>
            <Link
              href="/"
              className="mt-6 inline-block rounded-full bg-[#991b25] px-8 py-3 font-bold text-white"
            >
              ဈေးဝယ်ရန်
            </Link>
          </section>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
            <section className="space-y-4">
              {items.map((item, index) => (
                <article
                  key={`${item.product_id}-${item.variant_id}-${index}`}
                  className="rounded-2xl border border-amber-200 bg-white p-5 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="font-extrabold text-stone-800">
                        {item.product_name_my}
                      </h2>
                      <p className="mt-1 text-sm text-amber-700">
                        {item.variant_label}
                      </p>
                      <p className="mt-2 text-sm text-stone-500">
                        တစ်ခုစျေး {money(item.unit_price_mmk)}
                      </p>
                    </div>
                    <button
                      onClick={() => removeItem(index)}
                      className="rounded-lg bg-red-50 px-3 py-2 text-sm font-bold text-red-700"
                    >
                      ဖျက်ရန်
                    </button>
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-amber-100 pt-4">
                    <div className="flex items-center gap-3">
                      <button
                        onClick={() => changeQuantity(index, -1)}
                        className="h-9 w-9 rounded-lg border border-amber-300 font-bold text-[#991b25]"
                      >
                        −
                      </button>
                      <span className="min-w-8 text-center font-bold">
                        {item.quantity}
                      </span>
                      <button
                        onClick={() => changeQuantity(index, 1)}
                        className="h-9 w-9 rounded-lg border border-amber-300 font-bold text-[#991b25]"
                      >
                        +
                      </button>
                    </div>
                    <p className="font-extrabold text-[#991b25]">
                      {money(item.quantity * item.unit_price_mmk)}
                    </p>
                  </div>
                </article>
              ))}
            </section>

            <aside className="h-fit rounded-2xl border border-amber-200 bg-white p-6 shadow-sm">
              <h2 className="text-xl font-extrabold text-[#8f1721]">
                ငွေစာရင်း
              </h2>
              <div className="mt-5 flex justify-between text-sm">
                <span className="text-stone-600">ပစ္စည်းအရေအတွက်</span>
                <span className="font-bold">
                  {items.reduce((sum, item) => sum + item.quantity, 0)}
                </span>
              </div>
              <div className="mt-4 flex justify-between border-t border-amber-100 pt-4">
                <span className="font-bold">ပစ္စည်းတန်ဖိုး</span>
                <span className="text-lg font-extrabold text-[#991b25]">
                  {money(subtotal)}
                </span>
              </div>
              <p className="mt-3 text-xs leading-5 text-stone-500">
                ပို့ဆောင်ခနှင့် Point လျှော့ငွေကို Checkout စာမျက်နှာတွင်
                တွက်ချက်ပေးပါမည်။
              </p>
              <Link
                href="/checkout"
                className="mt-6 block rounded-xl bg-[#991b25] py-4 text-center font-extrabold text-white shadow-md hover:bg-[#74121b]"
              >
                အော်ဒါတင်ရန် →
              </Link>
              <Link
                href="/"
                className="mt-4 block text-center text-sm font-bold text-[#991b25]"
              >
                ဆက်လက်ဈေးဝယ်ရန်
              </Link>
            </aside>
          </div>
        )}
      </div>
    </main>
  );
}
