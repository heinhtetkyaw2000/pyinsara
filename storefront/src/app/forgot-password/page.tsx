"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setMessage("");
    setSuccess(false);

    try {
      // Via the API route so the request is rate limited server-side.
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: phone.trim() }),
      });
      const data = await response.json().catch(() => null);

      if (!response.ok || !data?.success) {
        setMessage(
          data?.error || "တောင်းဆိုမှု မအောင်မြင်ပါ။ ပြန်ကြိုးစားပါ။"
        );
        return;
      }

      setSuccess(true);
      setMessage(
        data.message ||
          "Recovery တောင်းဆိုချက် လက်ခံရရှိပါပြီ။ Admin မှ စစ်ဆေးပေးပါမည်။"
      );
    } catch {
      setMessage("တောင်းဆိုမှု မအောင်မြင်ပါ။ ပြန်ကြိုးစားပါ။");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#fffdf9] px-4 py-8">
      <section className="w-full max-w-md rounded-3xl border border-[#b99558]/40 bg-white p-7 shadow-sm">
        <div className="mb-6 flex flex-col items-center">
          <Image
            src="/pyinsara-logo.jpg"
            alt="Pyinsara"
            width={76}
            height={76}
            className="rounded-xl object-contain"
          />
          <h1 className="mt-4 text-2xl font-extrabold text-[#791e30]">
            Password Recovery
          </h1>
          <p className="mt-2 text-center text-sm text-gray-500">
            Customer အကောင့် Password ပြန်လည်ရယူရန်
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="အကောင့်ဖွင့်ထားသော ဖုန်းနံပါတ်"
            autoComplete="tel"
            className="w-full rounded-xl border border-gray-300 p-3 outline-none focus:border-[#791e30]"
            required
          />

          {message && (
            <p className={`rounded-xl p-3 text-sm ${
              success
                ? "bg-green-50 text-green-700"
                : "bg-red-50 text-red-700"
            }`}>
              {message}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-[#791e30] py-3 font-bold text-white disabled:opacity-50"
          >
            {loading ? "တောင်းဆိုနေပါသည်..." : "Recovery တောင်းမည်"}
          </button>
        </form>

        <Link
          href="/login"
          className="mt-6 block text-center text-sm font-semibold text-[#791e30]"
        >
          ← Login သို့ပြန်သွားမည်
        </Link>
      </section>
    </main>
  );
}
