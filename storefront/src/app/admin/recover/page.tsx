"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

export default function AdminRecoverPage() {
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

    const { data, error } = await supabase.rpc(
      "request_admin_recovery",
      { p_phone: phone.trim() }
    );

    if (error) {
      setMessage("တောင်းဆိုမှု မအောင်မြင်ပါ။ ပြန်ကြိုးစားပါ။");
    } else if (data === true) {
      setSuccess(true);
      setMessage("Recovery တောင်းဆိုချက် လက်ခံရရှိပါပြီ။ Admin စစ်ဆေးပေးပါမည်။");
    } else {
      setMessage("ဖုန်းနံပါတ် မှန်ကန်မှု စစ်ဆေးပါ။");
    }

    setLoading(false);
  }  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f7f1e8] px-4">
      <section className="w-full max-w-md rounded-3xl border border-[#b99558]/40 bg-white p-8 shadow-xl">
        <div className="mb-6 flex flex-col items-center">
          <Image
            src="/pyinsara-logo.jpg"
            alt="Pyinsara"
            width={80}
            height={80}
            className="rounded-full border-2 border-[#b99558]"
          />
          <h1 className="mt-4 text-2xl font-extrabold text-[#791e30]">
            Admin Recovery
          </h1>
          <p className="mt-2 text-center text-sm text-gray-500">
            Admin အကောင့် Password ပြန်လည်ရယူရန်
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Admin ဖုန်းနံပါတ်"
            className="w-full rounded-xl border p-3"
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
          href="/admin/login"
          className="mt-6 block text-center text-sm text-[#791e30]"
        >
          ← Admin Login သို့ပြန်သွားမည်
        </Link>
      </section>
    </main>
  );
}
