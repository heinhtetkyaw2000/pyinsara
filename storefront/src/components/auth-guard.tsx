"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

// Login မဝင်ရသေးဘဲ ဝင်ကြည့်နိုင်သော စာမျက်နှာများ။
// Admin စာမျက်နှာများတွင် ကိုယ်ပိုင် guard ရှိပြီးသားဖြစ်သည်။
const PUBLIC_PATHS = ["/login", "/register", "/forgot-password"];

function isPublicPath(pathname: string) {
  return (
    PUBLIC_PATHS.includes(pathname) ||
    pathname === "/admin" ||
    pathname.startsWith("/admin/")
  );
}

export default function AuthGuard({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const publicPath = isPublicPath(pathname);
  const [checking, setChecking] = useState(!publicPath);
  const [hasSession, setHasSession] = useState(false);
  const [mustChangePassword, setMustChangePassword] = useState(false);

  useEffect(() => {
    if (publicPath) {
      setChecking(false);
      return;
    }

    let active = true;

    // စကားဝှက် အသစ်ပြောင်းရန် လိုအပ်သော အကောင့်ကို /change-password
    // မှလွဲ၍ အခြား စာမျက်နှာများသို့ ဝင်ခွင့်မပေးပါ။
    function applySession(session: { user: { user_metadata?: Record<string, unknown> } } | null) {
      const mustChange = session?.user.user_metadata?.must_change_password === true;
      setMustChangePassword(mustChange);
      if (mustChange && pathname !== "/change-password") {
        router.replace("/change-password");
        return false;
      }
      return true;
    }

    async function checkSession() {
      const { data, error } = await supabase.auth.getSession();
      if (!active) return;

      if (error || !data.session) {
        router.replace("/login");
        return;
      }

      if (!applySession(data.session)) return;

      setHasSession(true);
      setChecking(false);
    }

    void checkSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === "SIGNED_OUT" || !session) {
        setHasSession(false);
        setMustChangePassword(false);
        router.replace("/login");
      } else if (applySession(session)) {
        setHasSession(true);
        setChecking(false);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [pathname, publicPath, router]);

  if (publicPath) return <>{children}</>;

  if (
    checking ||
    !hasSession ||
    (mustChangePassword && pathname !== "/change-password")
  ) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f7f1e8]">
        <p className="font-bold text-[#791e30]">
          ဝင်ရောက်မှု စစ်ဆေးနေပါသည်...
        </p>
      </main>
    );
  }

  return <>{children}</>;
}
