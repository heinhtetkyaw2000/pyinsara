"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const items = [
  { href: "/", icon: "⌂", label: "ပင်မ" },
  { href: "/community", icon: "◎", label: "ဆက်သွယ်ရေး" },
  { href: "/wallet", icon: "▤", label: "ပိုက်ဆံအိတ်" },
  { href: "/dhamma", icon: "✧", label: "သစ္စာဓမ္မ" },
  { href: "/account", icon: "♙", label: "အကောင့်" },
];

export default function MobileBottomNav() {
  const pathname = usePathname();

  if (pathname.startsWith("/admin")) return null;
  if (["/login", "/register", "/forgot-password"].includes(pathname)) return null;

  // Community ပင်မစာမျက်နှာမှာသာ Bottom Nav ပြမည်။
  if (
    pathname.startsWith("/community") &&
    pathname !== "/community"
  ) {
    return null;
  }

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 px-1.5 pb-[max(8px,env(safe-area-inset-bottom))] pt-2">
      <div className="mx-auto max-w-lg rounded-[22px] border border-[#e7d7b8] bg-white/95 shadow-[0_-5px_30px_rgba(76,16,31,0.12)] backdrop-blur-xl">
        <div className="grid grid-cols-5">
          {items.map((item) => {
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname === item.href ||
                  pathname.startsWith(item.href + "/");

            return (
              <Link
                key={item.href}
                href={item.href}
                className="flex min-w-0 flex-col items-center justify-center gap-1 py-2.5"
              >
                <span
                  className={`flex h-8 w-8 items-center justify-center rounded-xl text-lg transition ${
                    active
                      ? "bg-[#791e30] text-[#f1d493] shadow-md"
                      : "text-[#947c69]"
                  }`}
                >
                  {item.icon}
                </span>
                <span
                  className={`max-w-full truncate whitespace-nowrap px-0.5 text-[8px] font-bold ${
                    active ? "text-[#791e30]" : "text-[#927f70]"
                  }`}
                >
                  {item.label}
                </span>
                {active && (
                  <span className="h-1 w-3 rounded-full bg-[#c5a15e]" />
                )}
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
