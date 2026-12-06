"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export default function LoginPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function checkLogin() {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.user) return;

      if (active) setLoading(true);

      try {
        const { data: isAdmin, error: adminError } =
          await supabase.rpc("is_admin");

        if (adminError) throw adminError;

        if (!active) return;

        router.replace(isAdmin === true ? "/admin" : "/account");
        router.refresh();
      } catch {
        await supabase.auth.signOut();

        if (active) {
          setError("အကောင့်စစ်ဆေးရာတွင် အမှားဖြစ်နေပါသည်။");
          setLoading(false);
        }
      }
    }

    checkLogin();

    return () => {
      active = false;
    };
  }, [router]);

  async function googleLogin() {
    setError("");
    setLoading(true);

    const { error: loginError } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/login`,
      },
    });

    if (loginError) {
      setError("Google Login မအောင်မြင်ပါ။ " + loginError.message);
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-[80vh] items-center justify-center bg-[#f7f1e8] px-4 py-10">
      <section className="w-full max-w-md overflow-hidden rounded-3xl border border-[#b99558]/40 bg-white shadow-xl">
        <div className="bg-gradient-to-br from-[#541522] to-[#791e30] px-6 py-9 text-center text-white">
          <Image
            src="/pyinsara-logo.jpg"
            alt="Pyinsara Logo"
            width={88}
            height={88}
            className="mx-auto rounded-full border-2 border-[#e2c17d] object-cover"
            priority
          />

          <h1 className="mt-4 text-3xl font-extrabold">ပဉ္စရာ</h1>

          <p className="mt-1 text-xs tracking-[0.2em] text-[#e2c17d]">
            PYINSARA
          </p>

          <p className="mt-3 text-sm text-white/90">
            ထွန်းအမှုန့်စုံမှ ကြိုဆိုပါတယ်
          </p>
        </div>

        <div className="space-y-6 p-6 sm:p-8">
          <div className="text-center">
            <h2 className="text-xl font-extrabold text-[#791e30]">
              အကောင့်ဝင်ရန်
            </h2>

            <p className="mt-2 text-sm text-stone-500">
              Google အကောင့်ဖြင့် လုံခြုံစွာ ဝင်ရောက်နိုင်ပါသည်။
            </p>
          </div>

          <button
            type="button"
            onClick={googleLogin}
            disabled={loading}
            className="flex w-full items-center justify-center gap-3 rounded-xl border border-[#b99558] bg-white px-4 py-4 font-bold text-[#791e30] shadow-sm transition hover:bg-[#f7f1e8] disabled:opacity-50"
          >
            <svg
              viewBox="0 0 48 48"
              className="h-6 w-6"
              aria-hidden="true"
            >
              <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z" />
              <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.72 7.18l7.62 5.91c4.45-4.11 7.14-10.17 7.14-17.56Z" />
              <path fill="#FBBC05" d="M10.53 28.59A14.4 14.4 0 0 1 9.75 24c0-1.59.27-3.13.76-4.59l-7.98-6.19A23.9 23.9 0 0 0 0 24c0 3.87.93 7.52 2.56 10.78l7.97-6.19Z" />
              <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.91-5.89l-7.62-5.91c-2.12 1.42-4.83 2.27-8.29 2.27-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z" />
            </svg>

            {loading ? "ဝင်ရောက်နေပါသည်..." : "Google ဖြင့် ဝင်မည်"}
          </button>

          {error && (
            <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
              {error}
            </p>
          )}

          <p className="text-center text-xs leading-6 text-stone-500">
            Customer နှင့် Admin နှစ်မျိုးလုံး Google ဖြင့် ဝင်ရောက်နိုင်ပါသည်။
            Admin ခွင့်ပြုထားသော အကောင့်များသာ Admin Dashboard ကို ဝင်နိုင်ပါသည်။
          </p>

          <div className="border-t border-amber-100 pt-5 text-center">
            <Link
              href="/"
              className="text-sm font-semibold text-[#791e30]"
            >
              ← ပင်မစာမျက်နှာသို့ ပြန်သွားရန်
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
