"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";

export default function RegisterPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [customerCode, setCustomerCode] = useState("");
  const [copied, setCopied] = useState(false);

  async function copyCustomerCode() {
    try {
      await navigator.clipboard.writeText(customerCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Copy လုပ်မရပါ။ Code ကို ဖိထားပြီး ကိုယ်တိုင်ကူးယူပါ။");
    }
  }

  async function handleRegister(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");

    if (password !== confirmPassword) {
      setError("Password နှစ်ခု မတူညီပါ။");
      return;
    }
    if (password.length < 8) {
      setError("Password အနည်းဆုံး ၈ လုံး ထည့်ပါ။");
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName, phone, password }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "အကောင့်ဖွင့်မရပါ။");
      setCustomerCode(result.customerCode);
    } catch (err) {
      setError(err instanceof Error ? err.message : "အကောင့်ဖွင့်မရပါ။");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#fffdf9] flex items-center justify-center px-4 py-8">
      <section className="w-full max-w-md rounded-2xl border border-[#e8dfd3] bg-white p-6 shadow-sm">
        <div className="mb-6 flex flex-col items-center">
          <Image src="/pyinsara-logo.jpg" alt="Pyinsara" width={76} height={76} className="rounded-xl object-contain" />
          <h1 className="mt-3 text-2xl font-bold text-[#791e30]">ပဉ္စရာ</h1>
          <p className="mt-1 text-sm text-gray-500">Customer အကောင့်ဖွင့်ရန်</p>
        </div>

        {customerCode ? (
          <div className="space-y-4 text-center">
            <div className="rounded-xl bg-[#f7f1e8] p-5">
              <p className="text-sm text-gray-600">သင့် Customer Code</p>
              <p className="mt-2 text-2xl font-extrabold tracking-wide text-[#791e30]">{customerCode}</p>
              <button type="button" onClick={copyCustomerCode} className="mt-3 rounded-lg border border-[#791e30] bg-white px-5 py-2 text-sm font-semibold text-[#791e30]">
                {copied ? "ကူးယူပြီးပါပြီ ✓" : "📋 Copy ကူးယူရန်"}
              </button>
              <p className="mt-2 text-xs text-gray-500">ဒီ Code ကို သိမ်းထားပါ။ နောက်တစ်ကြိမ် Login ဝင်ရာတွင် အသုံးပြုရပါမည်။</p>
            </div>
            <button onClick={() => router.replace("/login")} className="w-full rounded-xl bg-[#791e30] py-3 font-bold text-white">Login ဝင်ရန်</button>
          </div>
        ) : (
          <form onSubmit={handleRegister} className="space-y-4">
            <div>
              <label className="mb-2 block text-sm font-medium text-[#302326]">အမည် (မဖြည့်လည်းရသည်)</label>
              <input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="အမည်" className="w-full rounded-xl border border-gray-300 px-4 py-3 outline-none focus:border-[#791e30]" />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-[#302326]">ဖုန်းနံပါတ်</label>
              <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="ဖုန်းနံပါတ်ထည့်ပါ" autoComplete="tel" className="w-full rounded-xl border border-gray-300 px-4 py-3 outline-none focus:border-[#791e30]" required />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-[#302326]">Password (အနည်းဆုံး ၈ လုံး)</label>
              <input type={showPassword ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password ထည့်ပါ" autoComplete="new-password" className="w-full rounded-xl border border-gray-300 px-4 py-3 outline-none focus:border-[#791e30]" required minLength={8} />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-[#302326]">Password အတည်ပြုရန်</label>
              <input type={showPassword ? "text" : "password"} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Password ပြန်ထည့်ပါ" autoComplete="new-password" className="w-full rounded-xl border border-gray-300 px-4 py-3 outline-none focus:border-[#791e30]" required minLength={8} />
            </div>
            <label className="flex items-center gap-2 text-sm text-[#791e30]">
              <input type="checkbox" checked={showPassword} onChange={(e) => setShowPassword(e.target.checked)} />
              Password ကြည့်ရန်
            </label>
            {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
            <button type="submit" disabled={loading} className="w-full rounded-xl bg-[#791e30] py-3 font-semibold text-white disabled:opacity-60">
              {loading ? "အကောင့်ဖွင့်နေပါသည်..." : "အကောင့်ဖွင့်မည်"}
            </button>
          </form>
        )}

        <p className="mt-5 text-center text-sm text-gray-600">
          အကောင့်ရှိပြီးသားလား။ <Link href="/login" className="font-semibold text-[#791e30]">Login ဝင်ရန်</Link>
        </p>
      </section>
    </main>
  );
}
