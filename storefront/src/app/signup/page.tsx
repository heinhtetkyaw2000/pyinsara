"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export default function SignupPage() {
  const router = useRouter();
  const [form, setForm] = useState({
    fullName: "",
    username: "",
    phone: "",
    email: "",
    birthday: "",
    password: "",
    confirmPassword: "",
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  function update(field: string, value: string) {
    setForm((old) => ({ ...old, [field]: value }));
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setMessage("");

    if (form.password.length < 6) {
      setError("Password အနည်းဆုံး ၆ လုံး ထည့်ပါ။");
      return;
    }

    if (form.password !== form.confirmPassword) {
      setError("Password နှစ်ခု မတူပါ။");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: form.fullName,
          username: form.username,
          phone: form.phone,
          email: form.email,
          birthday: form.birthday,
          password: form.password,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "အကောင့်ဖွင့်မရပါ။");
      }

      if (result.session?.access_token && result.session?.refresh_token) {
        const { error: sessionError } = await supabase.auth.setSession({
          access_token: result.session.access_token,
          refresh_token: result.session.refresh_token,
        });

        if (sessionError) throw sessionError;

        router.replace("/account");
        router.refresh();
        return;
      }

      setMessage(
        result.error ||
          "အကောင့်ဖွင့်ပြီးပါပြီ။ Login စာမျက်နှာသို့ သွားနိုင်ပါပြီ။"
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "အကောင့်ဖွင့်ရာတွင် အမှားဖြစ်နေပါသည်။"
      );
    } finally {
      setLoading(false);
    }
  }

  const inputClass =
    "mt-2 w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-stone-800 outline-none focus:border-[#b99558] focus:ring-2 focus:ring-[#b99558]/20";

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f7f1e8] px-4 py-8">
      <section className="w-full max-w-lg overflow-hidden rounded-3xl border border-[#b99558]/40 bg-white shadow-xl">
        <div className="bg-gradient-to-br from-[#541522] to-[#791e30] px-6 py-7 text-center text-white">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border-2 border-[#e2c17d] bg-white text-3xl font-bold text-[#791e30]">
            ပ
          </div>
          <h1 className="mt-3 text-2xl font-extrabold">အကောင့်အသစ်ဖွင့်ရန်</h1>
          <p className="mt-1 text-xs tracking-[0.2em] text-[#e2c17d]">
            PYINSARA
          </p>
        </div>

        <form onSubmit={submit} className="space-y-4 p-6 sm:p-8">
          <label className="block text-sm font-bold text-stone-700">
            အမည်အပြည့်အစုံ
            <input
              required
              maxLength={100}
              autoComplete="name"
              value={form.fullName}
              onChange={(e) => update("fullName", e.target.value)}
              placeholder="သင့်အမည်"
              className={inputClass}
            />
          </label>

          <label className="block text-sm font-bold text-stone-700">
            Username
            <input
              required
              minLength={3}
              maxLength={30}
              pattern="[A-Za-z0-9_.-]+"
              autoComplete="username"
              value={form.username}
              onChange={(e) => update("username", e.target.value)}
              placeholder="ဥပမာ - pyinsara123"
              className={inputClass}
            />
            <span className="mt-1 block text-xs font-normal text-stone-500">
              အင်္ဂလိပ်အက္ခရာ၊ နံပါတ်၊ _ . - သာ အသုံးပြုပါ။
            </span>
          </label>

          <label className="block text-sm font-bold text-stone-700">
            ဖုန်းနံပါတ်
            <input
              required
              type="tel"
              autoComplete="tel"
              value={form.phone}
              onChange={(e) => update("phone", e.target.value)}
              placeholder="ဖုန်းနံပါတ်"
              className={inputClass}
            />
          </label>

          <label className="block text-sm font-bold text-stone-700">
            Email
            <input
              required
              type="email"
              autoComplete="email"
              value={form.email}
              onChange={(e) => update("email", e.target.value)}
              placeholder="example@email.com"
              className={inputClass}
            />
            <span className="mt-1 block text-xs font-normal text-stone-500">
              Password မေ့သွားပါက ပြန်လည်သတ်မှတ်ရန် အသုံးပြုပါမည်။
            </span>
          </label>

          <label className="block text-sm font-bold text-stone-700">
            မွေးနေ့
            <input
              required
              type="date"
              value={form.birthday}
              onChange={(e) => update("birthday", e.target.value)}
              className={inputClass}
            />
          </label>

          <label className="block text-sm font-bold text-stone-700">
            Password
            <input
              required
              type="password"
              minLength={6}
              maxLength={128}
              autoComplete="new-password"
              value={form.password}
              onChange={(e) => update("password", e.target.value)}
              placeholder="အနည်းဆုံး ၆ လုံး"
              className={inputClass}
            />
          </label>

          <label className="block text-sm font-bold text-stone-700">
            Password ထပ်ဖြည့်ပါ
            <input
              required
              type="password"
              autoComplete="new-password"
              value={form.confirmPassword}
              onChange={(e) => update("confirmPassword", e.target.value)}
              placeholder="Password ပြန်ဖြည့်ပါ"
              className={inputClass}
            />
          </label>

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

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-[#791e30] px-4 py-3 font-bold text-white shadow-md transition hover:bg-[#541522] disabled:opacity-50"
          >
            {loading ? "အကောင့်ဖွင့်နေပါသည်..." : "အကောင့်ဖွင့်မည်"}
          </button>

          <p className="text-center text-sm text-stone-600">
            အကောင့်ရှိပြီးသားလား။{" "}
            <Link href="/login" className="font-bold text-[#791e30]">
              Login ဝင်ရန်
            </Link>
          </p>
        </form>
      </section>
    </main>
  );
}
