"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function AdminSetupPage() {
  const router = useRouter();
  const [setupSecret, setSetupSecret] = useState("");
  const [fullName, setFullName] = useState("Pyinsara Admin");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [customerCode, setCustomerCode] = useState("");

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/auth/bootstrap-admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ setupSecret, fullName, phone, password }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Admin setup မအောင်မြင်ပါ။");
      setCustomerCode(result.customerCode || "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Admin setup မအောင်မြင်ပါ။");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#f7f1e8] flex items-center justify-center px-4 py-8">
      <section className="w-full max-w-md rounded-3xl border border-[#b99558]/40 bg-white p-6 shadow-xl">
        <h1 className="text-xl font-extrabold text-[#791e30]">Initial Admin Setup</h1>
        <p className="mt-2 text-sm text-gray-500">ပထမဆုံး Admin အကောင့်တစ်ခု ဖန်တီးရန်သာ အသုံးပြုပါ။ Admin ရှိပြီးပါက Setup ပိတ်သွားပါမည်။</p>
        {customerCode ? (
          <div className="mt-5 space-y-4 text-center">
            <p className="rounded-xl bg-[#f7f1e8] p-4 text-[#791e30] font-extrabold">Customer Code: {customerCode}</p>
            <p className="text-sm text-gray-600">Admin အကောင့် ဖန်တီးပြီးပါပြီ။ Admin Login သို့ ဝင်နိုင်ပါပြီ။</p>
            <button onClick={() => router.replace("/admin/login")} className="w-full rounded-xl bg-[#791e30] py-3 font-bold text-white">Admin Login</button>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-5 space-y-3">
            <input value={setupSecret} onChange={(e) => setSetupSecret(e.target.value)} placeholder="Setup Secret" type="password" className="w-full rounded-xl border p-3" required />
            <input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Admin အမည်" className="w-full rounded-xl border p-3" />
            <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Admin ဖုန်းနံပါတ်" type="tel" className="w-full rounded-xl border p-3" required />
            <input value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password (အနည်းဆုံး ၈ လုံး)" type="password" minLength={8} className="w-full rounded-xl border p-3" required />
            {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
            <button disabled={loading} className="w-full rounded-xl bg-[#791e30] py-3 font-bold text-white disabled:opacity-50">{loading ? "ဖန်တီးနေပါသည်..." : "Admin အကောင့်ဖန်တီးမည်"}</button>
          </form>
        )}
      </section>
    </main>
  );
}
