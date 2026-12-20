"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const router = useRouter();
  const [customerCode, setCustomerCode] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleLogin(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customerCode, password }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Login ဝင်မရပါ။");

      router.replace(result.mustChangePassword ? "/change-password" : "/account");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login ဝင်မရပါ။");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#fffdf9] flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-md rounded-2xl border border-[#e8dfd3] bg-white p-6 shadow-sm">
        <div className="mb-6 flex flex-col items-center">
          <Image src="/pyinsara-logo.jpg" alt="Pyinsara" width={76} height={76} className="rounded-xl object-contain" />
          <h1 className="mt-3 text-2xl font-bold text-[#791e30]">ပဉ္စရာ</h1>
          <p className="mt-1 text-sm text-gray-500">Customer အကောင့်ဝင်ရန်</p>
        </div>

        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label className="mb-2 block text-sm font-medium text-[#302326]">Customer Code</label>
            <input
              value={customerCode}
              onChange={(e) => setCustomerCode(e.target.value.toUpperCase())}
              placeholder="ဥပမာ PY-000001"
              autoComplete="username"
              className="w-full rounded-xl border border-gray-300 px-4 py-3 outline-none focus:border-[#791e30]"
              required
            />
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium text-[#302326]">Password</label>
            <div className="flex overflow-hidden rounded-xl border border-gray-300 focus-within:border-[#791e30]">
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password ထည့်ပါ"
                autoComplete="current-password"
                className="min-w-0 flex-1 px-4 py-3 outline-none"
                required
              />
              <button type="button" onClick={() => setShowPassword(!showPassword)} className="px-4 text-sm font-medium text-[#791e30]">
                {showPassword ? "ဖျောက်ရန်" : "ကြည့်ရန်"}
              </button>
            </div>
          </div>

          {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

          <button type="submit" disabled={loading} className="w-full rounded-xl bg-[#791e30] py-3 font-semibold text-white disabled:opacity-60">
            {loading ? "ဝင်နေပါသည်..." : "အကောင့်ဝင်ရန်"}
          </button>
        </form>

        <div className="mt-5 flex flex-col items-center gap-3 text-sm">
          <Link href="/forgot-password" className="text-[#791e30]">Password မေ့နေပါသလား။</Link>
          <p className="text-gray-600">
            အကောင့်မရှိသေးပါသလား။{" "}
            <Link href="/register" className="font-semibold text-[#791e30]">အကောင့်ဖွင့်ရန်</Link>
          </p>
        </div>
      </div>
    </main>
  );
}
