"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

const PENDING_KEY = "pyinsara-pending-google-identity";

type PendingLogin =
  | { mode: "admin" }
  | { mode: "customer"; username: string; birthday: string };

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [birthday, setBirthday] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function verifyGoogleLogin() {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user) return;

      const pendingText = localStorage.getItem(PENDING_KEY);
      if (!pendingText) return;

      setLoading(true);

      try {
        const pending = JSON.parse(pendingText) as PendingLogin;

        // Admin ကို Username / မွေးနေ့ မစစ်ဘဲ အရင်စစ်မည်
        const { data: isAdmin, error: adminError } =
          await supabase.rpc("is_admin");

        if (adminError) throw adminError;

        if (isAdmin === true) {
          localStorage.removeItem(PENDING_KEY);
          if (active) {
            router.replace("/admin");
            router.refresh();
          }
          return;
        }

        // Admin မဟုတ်ပါက Customer အချက်အလက် စစ်မည်
        if (pending.mode !== "customer") {
          await supabase.auth.signOut();
          localStorage.removeItem(PENDING_KEY);
          if (active) {
            setError("ဤ Google အကောင့်တွင် Admin ခွင့်ပြုချက် မရှိပါ။");
          }
          return;
        }

        const { data: verified, error: verifyError } =
          await supabase.rpc("verify_my_account_identity", {
            p_username: pending.username,
            p_birthday: pending.birthday,
          });

        if (verifyError) throw verifyError;

        if (verified !== true) {
          await supabase.auth.signOut();
          localStorage.removeItem(PENDING_KEY);
          if (active) {
            setError("Username နှင့် မွေးနေ့ အချက်အလက် မကိုက်ညီပါ။");
          }
          return;
        }

        localStorage.removeItem(PENDING_KEY);

        if (active) {
          router.replace("/account");
          router.refresh();
        }
      } catch {
        await supabase.auth.signOut();
        localStorage.removeItem(PENDING_KEY);
        if (active) {
          setError("အကောင့်စစ်ဆေးရာတွင် အမှားဖြစ်နေပါသည်။ ပြန်ကြိုးစားပါ။");
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    verifyGoogleLogin();

    return () => {
      active = false;
    };
  }, [router]);

  async function startGoogleLogin(pending: PendingLogin) {
    setError("");
    setLoading(true);

    localStorage.setItem(PENDING_KEY, JSON.stringify(pending));

    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/login`,
      },
    });

    if (oauthError) {
      localStorage.removeItem(PENDING_KEY);
      setError("Google Login မအောင်မြင်ပါ။ " + oauthError.message);
      setLoading(false);
    }
  }

  async function customerLogin(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    const cleanUsername = username.trim();

    if (!cleanUsername || !birthday) {
      setError("Username နှင့် မွေးနေ့ နှစ်ခုလုံး ဖြည့်ပေးပါ။");
      return;
    }

    await startGoogleLogin({
      mode: "customer",
      username: cleanUsername,
      birthday,
    });
  }

  async function adminLogin() {
    await startGoogleLogin({ mode: "admin" });
  }

  return (
    <main className="flex min-h-[80vh] items-center justify-center bg-[#f7f1e8] px-4 py-10">
      <section className="w-full max-w-md overflow-hidden rounded-3xl border border-[#b99558]/40 bg-white shadow-xl">
        <div className="bg-gradient-to-br from-[#541522] to-[#791e30] px-6 py-8 text-center text-white">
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
        </div>

        <div className="space-y-6 p-6 sm:p-8">
          <div>
            <h2 className="text-center text-xl font-extrabold text-[#791e30]">
              အကောင့်ဝင်ရန်
            </h2>
            <p className="mt-2 text-center text-sm text-stone-500">
              Admin နှင့် Customer ဝင်ရောက်မှုကို သီးခြားစစ်ဆေးပါမည်။
            </p>
          </div>

          <form onSubmit={customerLogin} className="space-y-4">
            <p className="font-bold text-[#791e30]">Customer Login</p>

            <label className="block text-sm font-bold text-stone-700">
              Username
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="သင့် Username"
                autoComplete="username"
                required
                className="mt-2 w-full rounded-xl border border-stone-300 px-4 py-3 outline-none focus:border-[#b99558] focus:ring-2 focus:ring-[#b99558]/20"
              />
            </label>

            <label className="block text-sm font-bold text-stone-700">
              မွေးနေ့
              <input
                type="date"
                value={birthday}
                onChange={(e) => setBirthday(e.target.value)}
                required
                className="mt-2 w-full rounded-xl border border-stone-300 px-4 py-3 outline-none focus:border-[#b99558] focus:ring-2 focus:ring-[#b99558]/20"
              />
            </label>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl border border-[#b99558] bg-[#791e30] px-4 py-3 font-bold text-white shadow-md transition hover:bg-[#541522] disabled:opacity-50"
            >
              {loading ? "စစ်ဆေးနေပါသည်..." : "Customer - Google Login"}
            </button>
          </form>

          <div className="border-t border-amber-100 pt-5">
            <p className="mb-3 font-bold text-[#791e30]">Admin Login</p>
            <button
              type="button"
              onClick={adminLogin}
              disabled={loading}
              className="w-full rounded-xl border border-[#b99558] bg-white px-4 py-3 font-bold text-[#791e30] transition hover:bg-[#f7f1e8] disabled:opacity-50"
            >
              {loading ? "ဝင်ရောက်နေပါသည်..." : "Admin - Google Login"}
            </button>
            <p className="mt-2 text-xs text-stone-500">
              Admin အတွက် Username နှင့် မွေးနေ့ ဖြည့်ရန် မလိုပါ။
            </p>
          </div>

          {error && (
            <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
              {error}
            </p>
          )}

          <div className="border-t border-amber-100 pt-5 text-center">
            <Link href="/" className="text-sm font-semibold text-[#791e30]">
              ← ပင်မစာမျက်နှာသို့ ပြန်သွားရန်
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
