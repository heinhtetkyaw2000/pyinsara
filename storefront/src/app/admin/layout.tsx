"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

export default function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const isPublicAdminPage =
    pathname === "/admin/login" || pathname === "/admin/setup";

  const [checkingSession, setCheckingSession] = useState(!isPublicAdminPage);
  const [hasSession, setHasSession] = useState(isPublicAdminPage);

  // Admin role ကို Admin Login မှာ တစ်ကြိမ်သာ စစ်ဆေးသည်။
  // ဒီ Layout မှာ session ရှိ/မရှိသာ စစ်ပြီး is_admin RPC ကို ထပ်မခေါ်ပါ။
  useEffect(() => {
    if (isPublicAdminPage) {
      setHasSession(true);
      setCheckingSession(false);
      return;
    }

    let active = true;

    async function checkSession() {
      const { data, error } = await supabase.auth.getSession();
      if (!active) return;

      if (error || !data.session) {
        router.replace("/admin/login");
        return;
      }

      setHasSession(true);
      setCheckingSession(false);
    }

    void checkSession();
    return () => {
      active = false;
    };
  }, [isPublicAdminPage, router]);

  if (isPublicAdminPage) return <>{children}</>;

  if (checkingSession || !hasSession) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f7f1e8]">
        <p className="font-bold text-[#791e30]">
          ဝင်ရောက်မှု စစ်ဆေးနေပါသည်...
        </p>
      </main>
    );
  }

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[#f7f1e8]">
      <header className="max-w-full overflow-x-clip border-b border-[#b99558]/40 bg-[#541522] px-3 py-3 text-white sm:px-4 sm:py-4">
        <div className="mx-auto flex w-full min-w-0 max-w-7xl items-center justify-between gap-2">
          <Link href="/admin" className="min-w-0 truncate whitespace-nowrap font-extrabold text-base sm:text-lg">
            ပဉ္စရာ <span className="text-[#e2c17d]">ADMIN</span>
          </Link>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <Link href="/admin/settings" className="whitespace-nowrap rounded-lg border border-[#e2c17d] px-2 py-1.5 text-xs font-bold text-[#e2c17d] sm:px-3 sm:py-2 sm:text-sm">
              ဆက်တင်
            </Link>
            <Link href="/" className="whitespace-nowrap rounded-lg bg-[#e2c17d] px-2 py-1.5 text-xs font-bold text-[#541522] sm:px-3 sm:py-2 sm:text-sm">
              ပင်မသို့
            </Link>
          </div>
        </div>
      </header>
      {children}
    </div>
  );
}
