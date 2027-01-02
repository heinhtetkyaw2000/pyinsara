"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

type AdminCheck = "admin" | "denied" | "error";

// Admin စစ်ဆေးမှုကို is_admin() RPC ဖြင့် လုပ်သည် (ငွေပေးချေမှုဆက်တင်
// checkAdmin နှင့် တူညီသည်)။ admin_users table ကို fallback အဖြစ်သာ သုံးသည်။
async function checkAdmin(userId: string): Promise<AdminCheck> {
  const { data: isAdmin, error: rpcError } =
    await supabase.rpc("is_admin");

  if (!rpcError && isAdmin === true) return "admin";

  const { data: admin, error: tableError } = await supabase
    .from("admin_users")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();

  if (!tableError && admin) return "admin";

  if (!rpcError) return "denied";
  if (!tableError) return "denied";
  return "error";
}

export default function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const isPublicAdminPage =
    pathname === "/admin/login" ||
    pathname === "/admin/setup" ||
    pathname === "/admin/recover";

  const [checking, setChecking] = useState(!isPublicAdminPage);
  const [isAdmin, setIsAdmin] = useState(false);

  // စာမျက်နှာ ပြောင်းတိုင်း session + Admin အခွင့်ကို ပြန်စစ်သည်။
  // စစ်နေစဉ် children ကို မပြပါ။ ငြင်းပယ်ခံရလျှင် / error ဖြစ်လျှင်
  // signOut မလုပ်ဘဲ Admin Login သို့ ပို့သည် (ပုံမှန် အကောင့် session မပျက်စေရန်)။
  useEffect(() => {
    if (isPublicAdminPage) {
      setChecking(false);
      return;
    }

    let active = true;
    setChecking(true);
    setIsAdmin(false);

    async function check() {
      const { data, error } = await supabase.auth.getSession();
      if (!active) return;

      if (error || !data.session) {
        router.replace("/admin/login");
        return;
      }

      const result = await checkAdmin(data.session.user.id);
      if (!active) return;

      if (result !== "admin") {
        router.replace("/admin/login");
        return;
      }

      setIsAdmin(true);
      setChecking(false);
    }

    void check();
    return () => {
      active = false;
    };
  }, [isPublicAdminPage, pathname, router]);

  if (isPublicAdminPage) return <>{children}</>;

  if (checking || !isAdmin) {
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
