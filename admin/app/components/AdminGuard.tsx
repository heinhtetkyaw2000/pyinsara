"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { supabase } from "../../lib/supabase";

export default function AdminGuard({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [allowed, setAllowed] = useState(false);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    if (pathname === "/login") {
      setChecking(false);
      setAllowed(true);
      return;
    }

    let active = true;

    async function checkAdmin() {
      const { data } = await supabase.auth.getSession();
      const user = data.session?.user;

      if (!user) {
        router.replace("/login");
        return;
      }

      const { data: isAdmin, error } =
        await supabase.rpc("is_admin");

      if (!active) return;

      if (error || isAdmin !== true) {
        await supabase.auth.signOut();
        router.replace("/login");
        return;
      }

      setAllowed(true);
      setChecking(false);
    }

    checkAdmin();

    return () => {
      active = false;
    };
  }, [pathname, router]);

  if (checking || !allowed) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        Loading Pyinsara...
      </div>
    );
  }

  return <>{children}</>;
}
