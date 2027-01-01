"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

export default function ChannelInvitePage() {
  const params = useParams();
  const router = useRouter();
  const code = String(params.code || "");

  const [checking, setChecking] = useState(true);
  const [signedIn, setSignedIn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let mounted = true;

    async function checkUser() {
      const { data, error } = await supabase.auth.getUser();
      if (!mounted) return;

      setSignedIn(!error && !!data.user);
      setChecking(false);
    }

    void checkUser();

    return () => {
      mounted = false;
    };
  }, []);

  async function joinChannel() {
    if (!signedIn || busy || !code) return;

    setBusy(true);
    setMessage("");

    const { data, error } = await supabase.rpc(
      "py_community_accept_channel_invite",
      { p_invite_code: code }
    );

    if (error) {
      setMessage(
        error.message.includes("expired")
          ? "ဖိတ်ခေါ်လင့်ခ် သက်တမ်းကုန်သွားပါပြီ။"
          : error.message.includes("usage")
          ? "ဒီဖိတ်ခေါ်လင့်ခ် အသုံးပြုခွင့် ပြည့်သွားပါပြီ။"
          : `ချန်နယ် ထဲဝင်မရပါ။ ${error.message}`
      );
      setBusy(false);
      return;
    }

    const result = Array.isArray(data) ? data[0] : data;
    const channelId = result?.channel_id;

    if (!channelId) {
      setMessage("ချန်နယ် အချက်အလက် ပြန်မရရှိပါ။ ထပ်မံကြိုးစားပါ။");
      setBusy(false);
      return;
    }

    router.replace(`/community/channels/${channelId}`);
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f7f1e8] p-4">
      <section className="w-full max-w-md rounded-3xl border border-[#e2c17d] bg-white p-6 text-center shadow-sm">
        <div className="text-5xl">🦉</div>
        <h1 className="mt-4 text-xl font-black text-[#791e30]">
          Pyinsara ချန်နယ် ဖိတ်ခေါ်မှု
        </h1>
        <p className="mt-2 text-sm text-[#77665c]">
          သင့်ကို သီးသန့် ချန်နယ် ထဲသို့ ဖိတ်ခေါ်ထားပါတယ်။
        </p>

        {checking ? (
          <p className="mt-6 text-sm text-[#927f70]">စစ်ဆေးနေသည်...</p>
        ) : !signedIn ? (
          <div className="mt-6 rounded-xl bg-[#fffaf5] p-4 text-sm text-[#791e30]">
            ချန်နယ် ထဲဝင်ရန် အကောင့် Login ဝင်ထားဖို့ လိုအပ်ပါတယ်။
            <p className="mt-2 text-xs text-[#927f70]">
              Login ဝင်ပြီးနောက် ဒီဖိတ်ခေါ်လင့်ခ်ကို ပြန်ဖွင့်ပါ။
            </p>
            <Link
              href="/account"
              className="mt-4 inline-block rounded-xl bg-[#791e30] px-6 py-3 font-bold text-[#f1d493]"
            >
              Account သို့သွားမည်
            </Link>
          </div>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => void joinChannel()}
            className="mt-6 w-full rounded-xl bg-[#791e30] px-5 py-3 font-bold text-[#f1d493] disabled:opacity-50"
          >
            {busy ? "ဝင်နေသည်..." : "ချန်နယ် ထဲဝင်မည်"}
          </button>
        )}

        {message && (
          <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">
            {message}
          </p>
        )}

        <Link
          href="/community"
          className="mt-6 inline-block text-sm font-semibold text-[#927f70]"
        >
          ဆက်သွယ်ရေး သို့ပြန်မည်
        </Link>
      </section>
    </main>
  );
}
