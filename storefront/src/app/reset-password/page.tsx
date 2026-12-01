"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    async function checkSession() {
      const { data } = await supabase.auth.getSession();
      setReady(!!data.session);
      if (!data.session) {
        setError("Password ပြန်သတ်မှတ်ရန် Email ထဲက လင့်ခ်ကို ပြန်နှိပ်ပါ။");
      }
    }

    checkSession();

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) {
        setReady(true);
        setError("");
      }
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setMessage("");

    if (password.length < 6) {
      setError("Password အသစ် အနည်းဆုံး ၆ လုံး ထည့်ပါ။");
      return;
    }

    if (password !== confirmPassword) {
      setError("Password နှစ်ခု မတူပါ။");
      return;
    }

    setLoading(true);

    const { error } = await supabase.auth.updateUser({ password });

    if (error) {
      setError("Password ပြောင်းမရပါ။ " + error.message);
    } else {
      setMessage("Password အသစ် ပြောင်းပြီးပါပြီ။ Login စာမျက်နှာသို့ သွားနိုင်ပါပြီ။");
      setTimeout(() => router.replace("/login"), 1800);
    }

    setLoading(false);
  }

  return (
    <main className="flex min-h-[75vh] items-center justify-center bg-[#fff8eb] px-4 py-12">
      <section className="w-full max-w-md rounded-3xl border border-amber-200 bg-white p-6 shadow-xl sm:p-8">
        <div className="text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border-2 border-amber-300 bg-red-700 text-3xl text-white">ပ</div>
          <h1 className="mt-4 text-2xl font-extrabold text-red-800">Password အသစ် သတ်မှတ်ရန်</h1>
          <p className="mt-2 text-sm text-stone-500">Password အသစ်ကို နှစ်ကြိမ် ဖြည့်ပေးပါ။</p>
        </div>

        <form onSubmit={submit} className="mt-6 space-y-4">
          <label className="block text-sm font-bold text-stone-700">
            Password အသစ်
            <input type="password" required minLength={6} value={password} onChange={e => setPassword(e.target.value)} placeholder="အနည်းဆုံး ၆ လုံး" className="mt-2 w-full rounded-xl border p-3" />
          </label>

          <label className="block text-sm font-bold text-stone-700">
            Password အသစ် ထပ်ဖြည့်ပါ
            <input type="password" required minLength={6} value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} placeholder="Password ထပ်ဖြည့်ပါ" className="mt-2 w-full rounded-xl border p-3" />
          </label>

          {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          {message && <p className="rounded-xl bg-green-50 p-3 text-sm text-green-700">{message}</p>}

          <button type="submit" disabled={!ready || loading} className="w-full rounded-xl bg-red-800 py-4 font-bold text-white disabled:opacity-50">
            {loading ? "သိမ်းဆည်းနေသည်..." : "Password အသစ် သိမ်းမည်"}
          </button>
        </form>
      </section>
    </main>
  );
}
