"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function AdminLoginPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/login");
  }, [router]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f7f1e8]">
      <p className="font-bold text-[#791e30]">
        Login စာမျက်နှာသို့ သွားနေပါသည်...
      </p>
    </main>
  );
}
