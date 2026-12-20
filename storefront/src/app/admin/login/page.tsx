"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";

export default function AdminLoginPage() {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleLogin(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const response = await fetch("/api/auth/admin-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, password }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Admin Login မအောင်မြင်ပါ။");
      router.replace("/admin");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login မအောင်မြင်ပါ။");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f7f1e8] px-4">
      <section className="w-full max-w-md rounded-3xl border border-[#b99558]/40 bg-white p-8 shadow-xl">
        <div className="mb-5 flex flex-col items-center">
          <Image src="/pyinsara-logo.jpg" alt="Pyinsara" width={88} height={88} className="rounded-full border-2 border-[#b99558] object-contain" />
          <h1 className="mt-4 text-2xl font-extrabold text-[#791e30]">Pyinsara ADMIN</h1>
        </div>

        <form onSubmit={handleLogin} className="space-y-4">
          <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Admin ဖုန်းနံပါတ်" autoComplete="tel" className="w-full rounded-xl border p-3" required />
          <div className="flex rounded-xl border">
            <input type={showPassword ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" autoComplete="current-password" className="min-w-0 flex-1 rounded-xl p-3 outline-none" required />
            <button type="button" onClick={() => setShowPassword(!showPassword)} className="px-3 text-sm text-[#791e30]">{showPassword ? "ဖျောက်ရန်" : "ကြည့်ရန်"}</button>
          </div>
          {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          <button type="submit" disabled={loading} className="w-full rounded-xl bg-[#791e30] py-3 font-bold text-white disabled:opacity-50">{loading ? "စစ်ဆေးနေပါသည်..." : "Admin ဝင်မည်"}</button>
        </form>

        <button type="button" onClick={() => router.push("/admin/recover")} className="mt-5 w-full text-sm font-bold text-[#791e30]">Password မေ့နေပါသလား?</button>
        <button type="button" onClick={() => router.push("/")} className="mt-3 w-full text-sm text-[#791e30]">← ပင်မစာမျက်နှာ</button>
      </section>
    </main>
  );
}
