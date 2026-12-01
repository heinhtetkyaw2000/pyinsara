"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  { href: "/", label: "ပင်မ" },
  { href: "/products", label: "ပစ္စည်းများ" },
  { href: "/orders", label: "အော်ဒါများ" },
  { href: "/social", label: "Social" },
  { href: "/chat", label: "Chat" },
  { href: "/wallet", label: "Wallet" },
  { href: "/dhamma", label: "သစ္စာဓမ္မ" },
];

export default function SiteHeader() {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [search, setSearch] = useState("");

  function searchProducts(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const value = search.trim();
    if (value) {
      window.location.href = `/products?search=${encodeURIComponent(value)}`;
    }
  }

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-xl border-b border-[#eadfcf] shadow-sm">
      <div className="bg-[#4c101f] text-center text-[#efd49a] text-[10px] sm:text-xs py-2 tracking-wider">
        ✦ ထွန်းအမှုန့်စုံ · Pyinsara Premium Shopping ✦
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="h-[76px] flex items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-3 shrink-0">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#8c263b] to-[#4c101f] text-[#f0d18d] flex items-center justify-center text-2xl shadow-lg">
              ✦
            </div>
            <div>
              <div className="text-xl font-black text-[#641a2a] leading-tight">
                Pyinsara
              </div>
              <div className="text-[10px] text-[#a27c43] tracking-wider">
                ထွန်းအမှုန့်စုံ
              </div>
            </div>
          </Link>

          <nav className="hidden lg:flex items-center gap-5">
            {links.map((item) => {
              const active = item.href === "/"
                ? pathname === "/"
                : pathname === item.href || pathname.startsWith(item.href + "/");

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`text-xs font-bold transition ${
                    active ? "text-[#791e30]" : "text-gray-500 hover:text-[#791e30]"
                  }`}
                >
                  {item.label}
                  {active && <div className="h-[2px] bg-[#c5a15e] mt-2 rounded-full" />}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <form onSubmit={searchProducts} className="hidden md:flex items-center bg-[#f8f4ed] border border-[#eee3d2] rounded-xl px-3 h-10 w-40 xl:w-52">
              <span className="text-[#a17b46] mr-2">⌕</span>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ရှာဖွေရန်..."
                className="w-full min-w-0 bg-transparent outline-none text-xs"
              />
            </form>

            <Link
              href="/cart"
              aria-label="Cart"
              className="w-10 h-10 rounded-xl bg-[#791e30] text-[#f0d18d] flex items-center justify-center text-xl shadow-sm hover:bg-[#5b1425]"
            >
              ♧
            </Link>

            <Link
              href="/account"
              aria-label="Account"
              className="hidden sm:flex w-10 h-10 rounded-xl bg-[#f5eee3] text-[#791e30] items-center justify-center text-xl hover:bg-[#eadfcf]"
            >
              ♙
            </Link>

            <button
              type="button"
              onClick={() => setMenuOpen(!menuOpen)}
              aria-label="Toggle menu"
              className="lg:hidden w-10 h-10 rounded-xl border border-[#eadfcf] text-[#791e30] text-xl flex items-center justify-center"
            >
              {menuOpen ? "×" : "☰"}
            </button>
          </div>
        </div>

        {menuOpen && (
          <div className="lg:hidden border-t border-[#eee4d5] py-4">
            <form onSubmit={searchProducts} className="flex md:hidden items-center bg-[#f8f4ed] border border-[#eee3d2] rounded-xl px-3 h-11 mb-3">
              <span className="text-[#a17b46] mr-2">⌕</span>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ကုန်ပစ္စည်း ရှာဖွေရန်..."
                className="w-full bg-transparent outline-none text-sm"
              />
            </form>

            <div className="grid grid-cols-2 gap-2">
              {links.map((item) => {
                const active = pathname === item.href ||
                  (item.href !== "/" && pathname.startsWith(item.href + "/"));

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMenuOpen(false)}
                    className={`rounded-xl px-4 py-3 text-sm font-bold ${
                      active
                        ? "bg-[#791e30] text-[#f0d18d]"
                        : "bg-[#f8f4ed] text-[#694d42]"
                    }`}
                  >
                    {item.label} →
                  </Link>
                );
              })}
              <Link
                href="/account"
                onClick={() => setMenuOpen(false)}
                className="rounded-xl px-4 py-3 text-sm font-bold bg-[#f8f4ed] text-[#694d42]"
              >
                ကျွန်ုပ်၏အကောင့် →
              </Link>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
