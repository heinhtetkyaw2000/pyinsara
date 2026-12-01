"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setMessage("");

    if (mode === "register" && !name.trim()) {
      setError("အမည် ဖြည့်ပေးပါ။");
      return;
    }

    if (!email.trim() || password.length < 6) {
      setError("Email ဖြည့်ပြီး Password အနည်းဆုံး ၆ လုံး ထည့်ပါ။");
      return;
    }

    setLoading(true);

    try {
      if (mode === "register") {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { full_name: name.trim() } },
        });

        if (error) throw error;

        if (data.user && data.session) {
          await supabase.from("profiles").upsert({
            id: data.user.id,
            full_name: name.trim(),
          });
          router.push("/account");
          router.refresh();
          return;
        }

        setMessage("အကောင့်ဖွင့်ရန် Email သို့ ပို့ထားသော အတည်ပြုလင့်ခ်ကို နှိပ်ပါ။");
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

        if (error) throw error;
        router.push("/account");
        router.refresh();
        return;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "လုပ်ဆောင်ရာတွင် အမှားဖြစ်နေပါသည်။");
    } finally {
      setLoading(false);
    }
  }

  async function forgotPassword() {
    setError("");
    setMessage("");

    if (!email.trim()) {
      setError("Password ပြန်သတ်မှတ်ရန် Email အရင်ဖြည့်ပါ။");
      return;
    }

    setLoading(true);

    const { error } = await supabase.auth.resetPasswordForEmail(
      email.trim(),
      {
        redirectTo: `${window.location.origin}/reset-password`,
      }
    );

    if (error) {
      setError("Email ပို့မရပါ။ " + error.message);
    } else {
      setMessage("Password ပြန်သတ်မှတ်ရန် လင့်ခ်ကို Email သို့ ပို့ပြီးပါပြီ။ Email ကို စစ်ဆေးပါ။");
    }

    setLoading(false);
  }

  return (
    <main className="flex min-h-[75vh] items-center justify-center bg-[#fff8eb] px-4 py-12">
      <section className="w-full max-w-md overflow-hidden rounded-3xl border border-amber-200 bg-white shadow-xl">
        <div className="bg-gradient-to-r from-[#78121b] to-[#ad202b] px-6 py-9 text-center text-white">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border-2 border-amber-300 bg-white text-3xl text-[#991b25]">ပ</div>
          <h1 className="mt-4 text-3xl font-extrabold">ပဉ္စရာ</h1>
          <p className="mt-1 text-sm tracking-widest text-amber-200">PYINSARA ONLINE SHOPPING</p>
        </div>

        <div className="p-6 sm:p-8">
          <div className="mb-6 grid grid-cols-2 rounded-xl bg-amber-50 p-1">
            <button type="button" onClick={() => { setMode("login"); setError(""); setMessage(""); }} className={`rounded-lg py-3 text-sm font-bold ${mode === "login" ? "bg-[#991b25] text-white shadow" : "text-stone-600"}`}>
              Login ဝင်ရန်
            </button>
            <button type="button" onClick={() => { setMode("register"); setError(""); setMessage(""); }} className={`rounded-lg py-3 text-sm font-bold ${mode === "register" ? "bg-[#991b25] text-white shadow" : "text-stone-600"}`}>
              အကောင့်ဖွင့်ရန်
            </button>
          </div>

          <h2 className="mb-5 text-center text-xl font-extrabold text-[#8f1721]">
            {mode === "login" ? "မင်္ဂလာပါ" : "အကောင့်အသစ် ဖွင့်ရန်"}
          </h2>

          <form onSubmit={submit} className="space-y-4">
            {mode === "register" && (
              <label className="block text-sm font-bold text-stone-700">
                အမည်
                <input className="mt-2" value={name} onChange={e => setName(e.target.value)} placeholder="အမည် ဖြည့်ပါ" autoComplete="name" />
              </label>
            )}

            <label className="block text-sm font-bold text-stone-700">
              Email
              <input className="mt-2" type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="example@email.com" autoComplete="email" required />
            </label>

            <label className="block text-sm font-bold text-stone-700">
              Password
              <input className="mt-2" type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="အနည်းဆုံး ၆ လုံး" autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={6} required />
            </label>

            {mode === "login" && (
              <div className="text-right">
                <button type="button" onClick={forgotPassword} disabled={loading} className="text-sm font-bold text-[#991b25] underline">
                  Password မေ့နေပါသလား?
                </button>
              </div>
            )}

            {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
            {message && <p className="rounded-xl bg-green-50 p-3 text-sm text-green-700">{message}</p>}

            <button type="submit" disabled={loading} className="w-full rounded-xl bg-[#991b25] py-4 font-extrabold text-white shadow-md transition hover:bg-[#74121b] disabled:opacity-50">
              {loading ? "ခဏစောင့်ပါ..." : mode === "login" ? "Login ဝင်မည်" : "အကောင့်ဖွင့်မည်"}
            </button>
          </form>

          <div className="mt-6 border-t border-amber-100 pt-5 text-center">
            <Link href="/" className="text-sm font-semibold text-[#991b25]">← ပင်မစာမျက်နှာသို့ ပြန်သွားရန်</Link>
          </div>
        </div>
      </section>
    </main>
  );
}
