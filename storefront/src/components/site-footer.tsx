import Link from "next/link";

export default function SiteFooter() {
  return (
    <footer className="mt-16 border-t-4 border-amber-400 bg-[#861923] text-white">
      <div className="mx-auto max-w-7xl px-5 py-10">
        <div className="grid gap-8 sm:grid-cols-2">
          <div>
            <h2 className="text-2xl font-extrabold text-amber-300">
              ပဉ္စရာ | Pyinsara
            </h2>
            <p className="mt-3 text-sm leading-7 text-white/80">
              အရည်အသွေးကောင်းမွန်သော ကုန်ပစ္စည်းများကို
              မြန်မာနိုင်ငံအနှံ့ ပို့ဆောင်ပေးနေပါသည်။
            </p>
          </div>
          <div>
            <h3 className="font-bold text-amber-300">အမြန်လင့်ခ်များ</h3>
            <div className="mt-3 flex flex-col gap-3 text-sm text-white/90">
              <Link href="/">ပင်မစာမျက်နှာ</Link>
              <Link href="/cart">ဈေးခြင်းတောင်း</Link>
              <Link href="/orders">ကျွန်ုပ်၏ အော်ဒါများ</Link>
              <Link href="/account">ကျွန်ုပ်၏ အကောင့်</Link>
            </div>
          </div>
        </div>
        <div className="mt-8 border-t border-white/20 pt-5 text-center text-xs text-white/60">
          © 2026 Pyinsara. All rights reserved.
        </div>
      </div>
    </footer>
  );
}
