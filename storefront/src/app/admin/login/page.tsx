"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export default function AdminLoginPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function checkAdmin() {
      const { data: { session } } = await supabase.auth.getSession();

      if (!session) return;

      setLoading(true);

      const { data, error } = await supabase.rpc("is_admin");

      if (!active) return;

      if (error || data !== true) {
        setError("ဤ Google အကောင့်တွင် Admin ခွင့်ပြုချက်မရှိပါ။");
        setLoading(false);
        return;
      }

      router.replace("/admin");
      router.refresh();
    }

    checkAdmin();

    return () => {
      active = false;
    };
  }, [router]);

  async function googleLogin() {
    setError("");
    setLoading(true);

    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/admin/login`,
      },
    });

    if (error) {
      setError(error.message);
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f7f1e8] px-4">
      <section className="w-full max-w-md rounded-3xl border border-[#b99558]/40 bg-white p-8 text-center shadow-xl">
        <img
          src="/pyinsara-logo.jpg"
          alt="Pyinsara"
          className="mx-auto h-24 w-24 rounded-full border-2 border-[#b99558] object-contain"
        />

        <h1 className="mt-5 text-2xl font-extrabold text-[#791e30]">
          Pyinsara ADMIN
        </h1>

        <p className="mt-3 text-sm text-stone-600">
          Admin အကောင့်ဖြင့် ထပ်မံဝင်ရောက်ပါ။
        </p>

        <button
          onClick={googleLogin}
          disabled={loading}
          className="mt-7 w-full rounded-xl border border-[#b99558] px-5 py-4 font-bold text-[#791e30] hover:bg-[#f7f1e8] disabled:opacity-50"
        >
          {loading ? "စစ်ဆေးနေပါသည်..." : "Google ဖြင့် Admin ဝင်မည်"}
        </button>

        {error && (
          <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">
            {error}
          </p>
        )}

        <button
          onClick={() => router.push("/")}
          className="mt-6 text-sm font-semibold text-[#791e30]"
        >
          ← ပင်မစာမျက်နှာ
        </button>
      </section>
    </main>
  );
}
