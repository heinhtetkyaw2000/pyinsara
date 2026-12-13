"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import OwlLoader from "@/components/owl-loader";

export default function AccountPage() {
  const router = useRouter();

  const [userId, setUserId] = useState("");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [township, setTownship] = useState("");
  const [city, setCity] = useState("");
  const [points, setPoints] = useState(0);

  const [newEmail, setNewEmail] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    async function loadAccount() {
      const { data: auth } = await supabase.auth.getUser();

      if (!auth.user) {
        router.replace("/login");
        return;
      }

      const user = auth.user;
      setUserId(user.id);
      setEmail(user.email || "");
      setNewEmail(user.email || "");

      const [profileResult, pointsResult] = await Promise.all([
        supabase
          .from("profiles")
          .select("full_name,phone,address,township,city")
          .eq("id", user.id)
          .maybeSingle(),
        supabase
          .from("customer_points")
          .select("balance")
          .eq("user_id", user.id)
          .maybeSingle(),
      ]);

      if (profileResult.data) {
        setName(profileResult.data.full_name || "");
        setPhone(profileResult.data.phone || "");
        setAddress(profileResult.data.address || "");
        setTownship(profileResult.data.township || "");
        setCity(profileResult.data.city || "");
      }

      setPoints(Number(pointsResult.data?.balance || 0));
      setLoading(false);
    }

    loadAccount();
  }, [router]);

  async function saveProfile(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setMessage("");

    const { error } = await supabase.from("profiles").upsert({
      id: userId,
      full_name: name.trim(),
      phone: phone.trim(),
      address: address.trim(),
      township: township.trim(),
      city: city.trim(),
    });

    setMessage(error ? "အချက်အလက်သိမ်းဆည်းမရပါ။ " + error.message : "အချက်အလက် သိမ်းဆည်းပြီးပါပြီ။");
    setSaving(false);
  }

  async function changeEmail(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setMessage("");

    const value = newEmail.trim();
    if (!value || value === email) {
      setMessage("Email အသစ်ကို မှန်ကန်စွာ ထည့်ပါ။");
      setSaving(false);
      return;
    }

    const { error } = await supabase.auth.updateUser({ email: value });

    setMessage(
      error
        ? "Email ပြောင်းမရပါ။ " + error.message
        : "Email အတည်ပြုရန် Email အသစ်ထဲသို့ ပို့ထားသော လင့်ခ်ကို နှိပ်ပါ။"
    );
    setSaving(false);
  }

  async function changePassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setMessage("");

    if (newPassword.length < 6) {
      setMessage("Password အသစ် အနည်းဆုံး ၆ လုံး ရှိရပါမယ်။");
      setSaving(false);
      return;
    }

    if (newPassword !== confirmPassword) {
      setMessage("Password အသစ်နှစ်ခု မတူပါ။");
      setSaving(false);
      return;
    }

    const { error: loginError } = await supabase.auth.signInWithPassword({
      email,
      password: currentPassword,
    });

    if (loginError) {
      setMessage("လက်ရှိ Password မှားနေပါတယ်။");
      setSaving(false);
      return;
    }

    const { error } = await supabase.auth.updateUser({
      password: newPassword,
    });

    setMessage(error ? "Password ပြောင်းမရပါ။ " + error.message : "Password အသစ် ပြောင်းပြီးပါပြီ။");

    if (!error) {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    }

    setSaving(false);
  }

  async function logout() {
    await supabase.auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  if (loading) {
    return <OwlLoader className="min-h-screen" />;
  }

  return (
    <main className="min-h-screen bg-[#fffaf5] px-4 py-8 text-gray-800">
      <div className="mx-auto max-w-2xl space-y-6">
        <header className="rounded-2xl bg-red-700 p-6 text-white">
          <p className="text-sm text-yellow-200">PYINSARA</p>
          <h1 className="mt-2 text-2xl font-bold">ကျွန်ုပ်၏ အကောင့်</h1>
          <p className="mt-2 break-all">{email}</p>
          <div className="mt-5 rounded-xl bg-white/10 p-4">
            <p className="text-sm text-yellow-200">လက်ကျန်အမှတ်</p>
            <p className="text-3xl font-bold">{points.toLocaleString()} မှတ်</p>
            <p className="mt-1 text-xs">၁ မှတ် = ၁ ကျပ်</p>
          </div>
        </header>

        {message && (
          <p className="rounded-xl border border-yellow-300 bg-yellow-50 p-3 text-sm">
            {message}
          </p>
        )}

        <section className="rounded-2xl border bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-lg font-bold text-red-700">ကိုယ်ရေးအချက်အလက်</h2>
          <form onSubmit={saveProfile} className="space-y-3">
            <label className="block text-sm">အမည်
              <input required value={name} onChange={e => setName(e.target.value)} className="mt-1 w-full rounded-lg border p-3" />
            </label>
            <label className="block text-sm">ဖုန်းနံပါတ်
              <input required value={phone} onChange={e => setPhone(e.target.value)} className="mt-1 w-full rounded-lg border p-3" />
            </label>
            <label className="block text-sm">နေရပ်လိပ်စာ
              <textarea required value={address} onChange={e => setAddress(e.target.value)} className="mt-1 w-full rounded-lg border p-3" />
            </label>
            <label className="block text-sm">မြို့နယ်
              <input value={township} onChange={e => setTownship(e.target.value)} className="mt-1 w-full rounded-lg border p-3" />
            </label>
            <label className="block text-sm">မြို့
              <input value={city} onChange={e => setCity(e.target.value)} className="mt-1 w-full rounded-lg border p-3" />
            </label>
            <button disabled={saving} className="w-full rounded-lg bg-red-700 p-3 font-bold text-white disabled:opacity-50">
              {saving ? "သိမ်းဆည်းနေသည်..." : "အချက်အလက် သိမ်းမည်"}
            </button>
          </form>
        </section>

        <section className="rounded-2xl border bg-white p-5 shadow-sm">
          <h2 className="mb-3 text-lg font-bold text-red-700">Email ပြောင်းရန်</h2>
          <p className="mb-3 break-all text-sm text-gray-500">လက်ရှိ Email: {email}</p>
          <form onSubmit={changeEmail} className="space-y-3">
            <input type="email" required value={newEmail} onChange={e => setNewEmail(e.target.value)} placeholder="Email အသစ်" className="w-full rounded-lg border p-3" />
            <button disabled={saving} className="w-full rounded-lg bg-yellow-600 p-3 font-bold text-white disabled:opacity-50">
              Email ပြောင်းမည်
            </button>
          </form>
        </section>

        <section className="rounded-2xl border bg-white p-5 shadow-sm">
          <h2 className="mb-3 text-lg font-bold text-red-700">Password ပြောင်းရန်</h2>
          <form onSubmit={changePassword} className="space-y-3">
            <input type="password" required value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} placeholder="လက်ရှိ Password" className="w-full rounded-lg border p-3" />
            <input type="password" required value={newPassword} onChange={e => setNewPassword(e.target.value)} placeholder="Password အသစ် (အနည်းဆုံး ၆ လုံး)" className="w-full rounded-lg border p-3" />
            <input type="password" required value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} placeholder="Password အသစ် ထပ်ထည့်ပါ" className="w-full rounded-lg border p-3" />
            <button disabled={saving} className="w-full rounded-lg bg-yellow-600 p-3 font-bold text-white disabled:opacity-50">
              Password ပြောင်းမည်
            </button>
          </form>
        </section>

        <div className="grid grid-cols-2 gap-3">
          <Link href="/orders" className="rounded-xl border bg-white p-4 text-center font-bold text-red-700">ကျွန်ုပ်၏ အော်ဒါများ</Link>
          <Link href="/cart" className="rounded-xl border bg-white p-4 text-center font-bold text-red-700">ဈေးခြင်း</Link>
        </div>

        <button onClick={logout} className="w-full rounded-xl border border-red-300 bg-white p-3 font-bold text-red-700">
          အကောင့်မှ ထွက်မည်
        </button>
      </div>
    </main>
  );
}
