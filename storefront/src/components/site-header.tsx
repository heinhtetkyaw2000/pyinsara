"use client";

import Link from "next/link";

export default function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-[#B99558] bg-[#302326] shadow-lg">
      <div className="mx-auto flex max-w-7xl flex-col items-center px-3 pb-3 pt-3 sm:px-5">

        {/* Luxury Logo */}
        <Link
          href="/"
          className="flex flex-col items-center justify-center gap-1"
        >
          <div className="flex h-[76px] w-[76px] items-center justify-center rounded-full border-2 border-[#B99558] bg-[#F7F1E8] p-1 shadow-md">
            <img
              src="/pyinsara-logo.jpg"
              alt="ထွန်းအမှုန့်စုံ"
              className="h-full w-full rounded-full object-contain"
            />
          </div>

          <span className="text-xl font-extrabold tracking-wide text-[#E2C17D]">
            Pyinsara
          </span>

          <span className="text-[11px] tracking-widest text-[#F7F1E8]/80">
            ထွန်းအမှုန့်စုံ
          </span>
        </Link>

        {/* Navigation */}
        <nav className="mt-3 flex w-full items-center justify-center gap-3 border-t border-[#B99558]/40 pt-3">
          <Link
            href="/"
            className="rounded-full border border-[#B99558] bg-[#861D2B] px-5 py-2 text-sm font-bold text-[#F7F1E8] transition hover:bg-[#A52A3A]"
          >
            ပင်မ
          </Link>

          <Link
            href="/cart"
            aria-label="ဈေးခြင်းတောင်း"
            className="flex items-center gap-2 rounded-full border border-[#B99558] px-5 py-2 text-sm font-bold text-[#E2C17D] transition hover:bg-[#861D2B]"
          >
            <span className="text-lg">🛒</span>
            ဈေးခြင်းတောင်း
          </Link>

          <Link
            href="/account"
            aria-label="အကောင့်"
            className="flex items-center gap-2 rounded-full border border-[#B99558] px-5 py-2 text-sm font-bold text-[#E2C17D] transition hover:bg-[#861D2B]"
          >
            <span className="text-lg">👤</span>
            အကောင့်
          </Link>
        </nav>
      </div>
    </header>
  );
}
