"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const items = [
  { href: "/", icon: "⌂", label: "ပင်မ" },
  { href: "/products", icon: "▦", label: "ပစ္စည်း" },
  { href: "/social", icon: "◎", label: "Social" },
  { href: "/chat", icon: "☏", label: "Chat" },
  { href: "/wallet", icon: "▤", label: "Wallet" },
  { href: "/dhamma", icon: "✧", label: "သစ္စာဓမ္မ" },
];

export default function MobileBottomNav() {
  const pathname = usePathname();

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 md:hidden px-3 pb-[max(8px,env(safe-area-inset-bottom))] pt-2">
      <div className="mx-auto max-w-lg rounded-[24px] border border-[#e7d7b8] bg-white/95 backdrop-blur-xl shadow-[0_-5px_30px_rgba(76,16,31,0.12)]">
        <div className="grid grid-cols-6">
          {items.map((item) => {
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname === item.href || pathname.startsWith(item.href + "/");

            return (
              <Link
                key={item.href}
                href={item.href}
                className="flex flex-col items-center justify-center gap-1 py-3 min-w-0"
              >
                <span
                  className={`flex h-9 w-9 items-center justify-center rounded-xl text-xl transition ${
                    active
                      ? "bg-[#791e30] text-[#f1d493] shadow-md"
                      : "text-[#947c69]"
                  }`}
                >
                  {item.icon}
                </span>
                <span
                  className={`text-[9px] font-bold whitespace-nowrap ${
                    active ? "text-[#791e30]" : "text-[#927f70]"
                  }`}
                >
                  {item.label}
                </span>
                {active && (
                  <span className="h-1 w-4 rounded-full bg-[#c5a15e]" />
                )}
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
