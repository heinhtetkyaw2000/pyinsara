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

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [birthday, setBirthday] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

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
          setError("အကောင့်စစ်ဆေးရာတွင် အမှားဖြစ်နေပါသည်။");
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

  async function customerPasswordLogin(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setMessage("");
    setLoading(true);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: identifier.trim(),
          password,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Login မအောင်မြင်ပါ။");
      }

      const { error: sessionError } = await supabase.auth.setSession({
        access_token: result.session.access_token,
        refresh_token: result.session.refresh_token,
      });

      if (sessionError) throw sessionError;

      const { data: isAdmin, error: adminError } =
        await supabase.rpc("is_admin");

      if (adminError) throw adminError;

      router.replace(isAdmin === true ? "/admin" : "/account");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Login ပြုလုပ်မရပါ။"
      );
      setLoading(false);
    }
  }

  async function startGoogleLogin(pending: PendingLogin) {
    setError("");
    setMessage("");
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

  async function customerGoogleLogin(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (!username.trim() || !birthday) {
      setError("Username နှင့် မွေးနေ့ ဖြည့်ပေးပါ။");
      return;
    }

    await startGoogleLogin({
      mode: "customer",
      username: username.trim(),
      birthday,
    });
  }

  async function adminLogin() {
    await startGoogleLogin({ mode: "admin" });
  }

  async function forgotPassword() {
    setError("");
    setMessage("");

    const cleanEmail = email.trim().toLowerCase();

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError("Password ပြန်သတ်မှတ်ရန် Email မှန်ကန်စွာ ဖြည့်ပါ။");
      return;
    }

    setLoading(true);

    const { error: resetError } =
      await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: `${window.location.origin}/reset-password`,
      });

    if (resetError) {
      setError("Reset Email ပို့မရပါ။ " + resetError.message);
    } else {
      setMessage("Email ထဲသို့ Password ပြန်သတ်မှတ်ရန် Link ပို့ပေးလိုက်ပါပြီ။");
    }

    setLoading(false);
  }

  const inputClass =
    "mt-2 w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-stone-800 outline-none focus:border-[#b99558] focus:ring-2 focus:ring-[#b99558]/20";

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
          <h2 className="text-center text-xl font-extrabold text-[#791e30]">
            အကောင့်ဝင်ရန်
          </h2>

          <form onSubmit={customerPasswordLogin} className="space-y-4">
            <p className="font-bold text-[#791e30]">
              Customer - Password Login
            </p>

            <label className="block text-sm font-bold text-stone-700">
              ဖုန်းနံပါတ် သို့မဟုတ် Username
              <input
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="ဖုန်းနံပါတ် / Username"
                autoComplete="username"
                required
                className={inputClass}
              />
            </label>

            <label className="block text-sm font-bold text-stone-700">
              Password
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                autoComplete="current-password"
                required
                className={inputClass}
              />
            </label>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-[#791e30] px-4 py-3 font-bold text-white shadow-md hover:bg-[#541522] disabled:opacity-50"
            >
              {loading ? "ဝင်ရောက်နေပါသည်..." : "Login ဝင်မည်"}
            </button>
          </form>

          <div className="border-t border-amber-100 pt-5">
            <p className="mb-3 font-bold text-[#791e30]">
              Customer - Google Login
            </p>

            <form onSubmit={customerGoogleLogin} className="space-y-3">
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Username"
                required
                className={inputClass}
              />

              <input
                type="date"
                value={birthday}
                onChange={(e) => setBirthday(e.target.value)}
                required
                className={inputClass}
              />

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl border border-[#b99558] bg-white px-4 py-3 font-bold text-[#791e30] hover:bg-[#f7f1e8] disabled:opacity-50"
              >
                Google Login
              </button>
            </form>
          </div>

          <div className="border-t border-amber-100 pt-5">
            <p className="mb-3 font-bold text-[#791e30]">Admin Login</p>
            <button
              type="button"
              onClick={adminLogin}
              disabled={loading}
              className="w-full rounded-xl border border-[#b99558] bg-white px-4 py-3 font-bold text-[#791e30] hover:bg-[#f7f1e8] disabled:opacity-50"
            >
              Admin - Google Login
            </button>
          </div>

          <div className="space-y-3 border-t border-amber-100 pt-5">
            <p className="text-sm font-bold text-[#791e30]">
              Password မေ့သွားပါသလား။
            </p>

            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="အကောင့်ဖွင့်ထားသော Email"
              className={inputClass}
            />

            <button
              type="button"
              onClick={forgotPassword}
              disabled={loading}
              className="w-full rounded-xl border border-[#b99558] px-4 py-3 font-bold text-[#791e30] hover:bg-[#f7f1e8] disabled:opacity-50"
            >
              {loading ? "လုပ်ဆောင်နေပါသည်..." : "Password ပြန်သတ်မှတ်ရန် Email ပို့မည်"}
            </button>
          </div>

          {error && (
            <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
              {error}
            </p>
          )}

          {message && (
            <p className="rounded-xl bg-green-50 p-3 text-sm text-green-700">
              {message}
            </p>
          )}

          <div className="border-t border-amber-100 pt-5 text-center">
            <p className="mb-4 text-sm text-stone-600">
              အကောင့်မရှိသေးပါသလား။{" "}
              <Link href="/signup" className="font-bold text-[#791e30]">
                အကောင့်အသစ်ဖွင့်ရန်
              </Link>
            </p>

            <Link href="/" className="text-sm font-semibold text-[#791e30]">
              ← ပင်မစာမျက်နှာသို့ ပြန်သွားရန်
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
