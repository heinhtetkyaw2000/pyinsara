"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

export default function SiteHeader() {
  const pathname = usePathname();
  const [search, setSearch] = useState("");

  if (pathname !== "/") return null;

  function handleSearch(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    window.location.href = `/?q=${encodeURIComponent(search.trim())}#products`;
  }

  return (
    <header className="sticky top-0 z-40 border-b border-[#B99558] bg-[#302326] shadow-lg">
      <div className="mx-auto max-w-7xl px-4 pb-4 pt-3 sm:px-6">
        <Link
          href="/admin/login"
          className="flex items-center justify-center gap-3 sm:justify-start"
        >
          <div className="flex h-[62px] w-[62px] shrink-0 items-center justify-center rounded-full border-2 border-[#B99558] bg-[#F7F1E8] p-1 shadow-md sm:h-[70px] sm:w-[70px]">
            <img
              src="/pyinsara-logo.jpg"
              alt="ထွန်းအမှုန့်စုံ"
              className="h-full w-full rounded-full object-contain"
            />
          </div>

          <div className="flex flex-col justify-center">
            <span className="text-2xl font-extrabold tracking-wide text-[#E2C17D] sm:text-3xl">
              Pyinsara
            </span>
            <span className="mt-1 text-xs font-semibold tracking-widest text-[#F7F1E8]/90 sm:text-sm">
              ထွန်းအမှုန့်စုံ
            </span>
          </div>
        </Link>

        <form onSubmit={handleSearch} className="mx-auto mt-3 w-full max-w-3xl">
          <div className="flex h-11 items-center gap-2 overflow-hidden rounded-full border border-[#B99558] bg-[#F7F1E8] pl-4 pr-2 shadow-inner">
            <span className="text-xl text-[#861D2B]">⌕</span>

            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ပစ္စည်းများ ရှာဖွေရန်..."
              style={{ border: "none", background: "transparent", boxShadow: "none" }}
              className="min-w-0 flex-1 text-sm text-[#302326] outline-none placeholder:text-[#927F70]"
            />

            <button
              type="submit"
              className="shrink-0 rounded-full bg-[#861D2B] px-4 py-2 text-xs font-bold text-[#F7F1E8]"
            >
              ရှာရန်
            </button>
          </div>
        </form>
      </div>
    </header>
  );
}
