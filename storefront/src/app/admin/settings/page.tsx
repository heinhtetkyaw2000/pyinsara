"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export default function AdminSettingsPage() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function logout() {
    if (!window.confirm("Admin အကောင့်မှ ထွက်မှာ သေချာပါသလား။")) return;
    setBusy(true);
    setMessage("");
    const { error } = await supabase.auth.signOut();
    if (error) {
      setMessage("Logout မအောင်မြင်ပါ။ " + error.message);
      setBusy(false);
      return;
    }
    router.replace("/admin/login");
    router.refresh();
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <section className="rounded-3xl border border-[#b99558]/40 bg-white p-6 shadow-sm">
        <p className="text-xs font-bold tracking-widest text-[#916b2d]">PYINSARA ADMIN</p>
        <h1 className="mt-2 text-2xl font-extrabold text-[#541522]">Admin ဆက်တင်များ</h1>
        <p className="mt-2 text-sm text-stone-500">Admin အကောင့်ဆိုင်ရာ လုပ်ဆောင်ချက်များ</p>
        {message && <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{message}</p>}
        <div className="mt-6 border-t border-[#eadcc5] pt-5">
          <h2 className="font-bold text-[#791e30]">အကောင့်</h2>
          <p className="mt-1 text-sm text-stone-500">Admin စနစ်မှ လုံခြုံစွာ ထွက်ရန်</p>
          <button type="button" onClick={logout} disabled={busy} className="mt-4 w-full rounded-xl border border-red-300 bg-white p-3 font-bold text-red-700 disabled:opacity-50">
            {busy ? "ထွက်နေသည်..." : "အကောင့်မှ ထွက်မည်"}
          </button>
        </div>
      </section>
    </main>
  );
}
