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
  const [checking, setChecking] = useState(true);
  const [allowed, setAllowed] = useState(false);

  useEffect(() => {
    let active = true;

    async function verify() {
      if (pathname === "/admin/login") {
        if (active) setChecking(false);
        return;
      }

      const { data: { session } } = await supabase.auth.getSession();

      if (!session) {
        router.replace("/admin/login");
        return;
      }

      const { data, error } = await supabase.rpc("is_admin");

      if (!active) return;

      if (error || data !== true) {
        await supabase.auth.signOut();
        router.replace("/admin/login");
        return;
      }

      setAllowed(true);
      setChecking(false);
    }

    verify();

    return () => {
      active = false;
    };
  }, [pathname, router]);

  if (pathname === "/admin/login") return <>{children}</>;

  if (checking || !allowed) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f7f1e8]">
        <p className="font-bold text-[#791e30]">Admin ခွင့်ပြုချက် စစ်ဆေးနေပါသည်...</p>
      </main>
    );
  }

  async function logout() {
    await supabase.auth.signOut();
    router.replace("/admin/login");
  }

  return (
    <div className="min-h-screen bg-[#f7f1e8]">
      <header className="border-b border-[#b99558]/40 bg-[#541522] px-4 py-4 text-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between">
          <Link href="/admin" className="font-extrabold text-lg">
            ပဉ္စရာ <span className="text-[#e2c17d]">ADMIN</span>
          </Link>
          <button
            onClick={logout}
            className="rounded-lg border border-[#e2c17d] px-4 py-2 text-sm font-bold text-[#e2c17d]"
          >
            ထွက်မည်
          </button>
        </div>
      </header>
      {children}
    </div>
  );
}
