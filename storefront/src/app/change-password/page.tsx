"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export default function ChangePasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError("");
    if (password.length < 8) return setError("Password အနည်းဆုံး ၈ လုံး ထည့်ပါ။");
    if (password !== confirm) return setError("Password နှစ်ခု မတူပါ။");
    setBusy(true);
    const { error: updateError } = await supabase.auth.updateUser({
      password,
      data: { must_change_password: false },
    });
    setBusy(false);
    if (updateError) return setError(updateError.message);
    router.replace("/account"); router.refresh();
  }

  return <main className="flex min-h-screen items-center justify-center bg-[#f7f1e8] px-4 py-8"><section className="w-full max-w-md rounded-3xl border border-[#b99558]/40 bg-white p-6 shadow-sm"><h1 className="text-2xl font-extrabold text-[#791e30]">Password အသစ်ပြောင်းရန်</h1><p className="mt-2 text-sm text-stone-600">Admin ထုတ်ပေးထားသော ယာယီ Password ဖြင့် ဝင်ထားပါသည်။ ဆက်လက်အသုံးပြုရန် Password အသစ်ပြောင်းပါ။</p><form onSubmit={submit} className="mt-6 space-y-4"><input type="password" autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Password အသစ် (အနည်းဆုံး ၈ လုံး)" className="w-full rounded-xl border p-3" required/><input type="password" autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)} placeholder="Password အသစ် ထပ်ထည့်ပါ" className="w-full rounded-xl border p-3" required/>{error&&<p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}<button disabled={busy} className="w-full rounded-xl bg-[#791e30] py-3 font-bold text-white disabled:opacity-50">{busy?"ပြောင်းနေပါသည်...":"Password အသစ်သတ်မှတ်မည်"}</button></form></section></main>;
}
