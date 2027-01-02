"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import OwlLoader from "@/components/owl-loader";
import { getPushState, subscribeToPush, unsubscribeFromPush } from "@/lib/push";

// RPC မရှိသေးလျှင် (SQL မပြေးရသေးလျှင်) PostgREST က ပြန်ပေးသော အမှား
function isMissingRpc(error: { code?: string; message?: string } | null) {
  if (!error) return false;
  const message = (error.message || "").toLowerCase();
  return (
    error.code === "PGRST202" ||
    error.code === "42883" ||
    message.includes("could not find the function") ||
    message.includes("schema cache")
  );
}

// ကူးယူထားသော ဖိတ်ခေါ်လင့်ခ် / ကုဒ် မှ ကုဒ်သက်သက်ကို ထုတ်ယူသည်။
function extractInviteCode(raw: string): string {
  const decode = (text: string) => {
    try { return decodeURIComponent(text); } catch { return text; }
  };
  const value = raw.trim();
  const prefixed = value.match(/pyinsara:(?:room|group|invite):([^\s]+)/i);
  if (prefixed) return decode(prefixed[1]);
  const param = value.match(/[?&](?:join|invite|code|invite_code)=([^&#\s]+)/i);
  if (param) return decode(param[1]);
  const pathMatch = value.match(/\/(?:rooms|invite|join)\/([^/?#\s]+)/i);
  if (pathMatch && (value.includes("://") || value.startsWith("/"))) {
    return decode(pathMatch[1]);
  }
  return value;
}

export default function AccountSettingsPage() {
  const router = useRouter();
  const [userId, setUserId] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  // ဆက်သွယ်ရေး ဆက်တင်
  const [owlSoundEnabled, setOwlSoundEnabled] = useState(true);
  const [pushOn, setPushOn] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushNote, setPushNote] = useState("");
  const [privacy, setPrivacy] = useState({ show_last_seen: true, show_read_receipts: true, show_profile_photo: true });
  const [blockedUsers, setBlockedUsers] = useState<{ id: string; name: string }[]>([]);
  const [joinCode, setJoinCode] = useState("");

  // အကောင့် ဆက်တင်
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState("");
  const [avatarUploading, setAvatarUploading] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  useEffect(() => {
    let alive = true;
    async function load() {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) { router.replace("/login?next=/account/settings"); return; }
      const user = auth.user;
      if (user.user_metadata?.must_change_password === true) {
        router.replace("/change-password");
        return;
      }
      setUserId(user.id); setAuthEmail(user.email || "");
      const { data: profile } = await supabase.from("profiles")
        .select("full_name,phone,address,avatar_path").eq("id", user.id).maybeSingle();
      if (!alive) return;
      setName(profile?.full_name || ""); setPhone(profile?.phone || "");
      setAddress(profile?.address || "");
      if (profile?.avatar_path) {
        const { data: avatarData } = await supabase.storage
          .from("py-community-media")
          .createSignedUrl(profile.avatar_path, 3600);
        if (alive) setAvatarUrl(avatarData?.signedUrl || "");
      }
      try {
        const { data: priv, error: privError } = await supabase.from("profiles")
          .select("show_last_seen,show_read_receipts,show_profile_photo").eq("id", user.id).maybeSingle();
        if (!privError && priv) setPrivacy({
          show_last_seen: (priv as any).show_last_seen !== false,
          show_read_receipts: (priv as any).show_read_receipts !== false,
          show_profile_photo: (priv as any).show_profile_photo !== false,
        });
      } catch {}
      try {
        const { data: blockRows, error: blockError } = await supabase.from("py_community_blocks")
          .select("blocked_id").eq("blocker_id", user.id);
        if (!blockError && blockRows?.length) {
          const ids = blockRows.map((r: any) => r.blocked_id);
          const { data: profs } = await supabase.from("profiles")
            .select("id,full_name,username").in("id", ids);
          const nameById = new Map((profs || []).map((pr: any) => [pr.id, pr.full_name || pr.username || "အမည်မရှိ"]));
          setBlockedUsers(ids.map((id: string) => ({ id, name: nameById.get(id) || "အမည်မရှိ" })));
        } else if (!blockError) setBlockedUsers([]);
      } catch {}
      if (alive) setLoading(false);
    }
    void load();
    return () => { alive = false; };
  }, [router]);

  useEffect(() => {
    setOwlSoundEnabled(window.localStorage.getItem("pyinsara-community-owl-sound") !== "off");
    void getPushState().then((state) => setPushOn(state.subscribed));
    try {
      const params = new URLSearchParams(window.location.search);
      const code = params.get("join") || params.get("invite") || params.get("code");
      if (code) setJoinCode(code);
    } catch { /* ignore */ }
  }, []);

  async function togglePush() {
    if (pushBusy) return;
    setPushBusy(true); setPushNote("");
    if (pushOn) {
      await unsubscribeFromPush();
      setPushOn(false);
      setPushNote("ဖုန်း အသိပေးချက် ပိတ်ထားပါပြီ။");
    } else {
      const result = await subscribeToPush();
      if (result.ok) {
        setPushOn(true);
        setPushNote("ဖုန်း အသိပေးချက် ဖွင့်ထားပါပြီ။");
      } else if (result.reason === "permission-denied") {
        setPushNote("ဖုန်း ဆက်တင်မှာ အသိပေးချက် ခွင့်ပြုချက် ဖွင့်ပေးပါ။");
      } else if (result.reason === "not-configured" || result.reason === "not-ready") {
        setPushNote("အသိပေးချက် စနစ် ပြင်ဆင်နေဆဲပါ။ ခဏနေမှ ပြန်စမ်းပါ။");
      } else {
        setPushNote("ဒီဖုန်း/ဘရောက်ဆာမှာ အသိပေးချက် မရသေးပါ။");
      }
    }
    setPushBusy(false);
  }

  function toggleOwlSound() {
    const next = !owlSoundEnabled;
    setOwlSoundEnabled(next);
    window.localStorage.setItem("pyinsara-community-owl-sound", next ? "on" : "off");
  }

  async function togglePrivacy(field: keyof typeof privacy) {
    const next = { ...privacy, [field]: !privacy[field] };
    setPrivacy(next);
    try {
      const { error } = await supabase.from("profiles")
        .update({ [field]: next[field] }).eq("id", userId);
      if (error) throw error;
      setMessage("ကိုယ်ရေးကိုယ်တာ ဆက်တင် သိမ်းပြီးပါပြီ။");
    } catch {
      setPrivacy(privacy);
      setMessage("ဆက်တင် သိမ်းမရသေးပါ။ ဒေတာဘေ့စ် ပြင်ဆင်ပြီးမှ အလုပ်လုပ်ပါမည်။");
    }
  }

  async function unblockUser(targetId: string) {
    try {
      const { error } = await supabase.from("py_community_blocks")
        .delete().eq("blocker_id", userId).eq("blocked_id", targetId);
      if (error) throw error;
      setBlockedUsers((prev) => prev.filter((u) => u.id !== targetId));
      setMessage("ပိတ်ဆို့မှု ဖြုတ်လိုက်ပါပြီ။");
    } catch {
      setMessage("ပိတ်ဆို့မှု ဖြုတ်မရသေးပါ။ ဒေတာဘေ့စ် ပြင်ဆင်ပြီးမှ အလုပ်လုပ်ပါမည်။");
    }
  }

  async function joinGroupByCode() {
    const code = extractInviteCode(joinCode);
    if (!code || !userId) return;
    try {
      const { data, error } = await supabase.rpc(
        "py_community_accept_room_invite",
        { p_code: code }
      );
      if (!error) {
        const result = Array.isArray(data) ? data[0] : data;
        const roomId =
          typeof result === "string" ? result
          : (result as { room_id?: string; id?: string } | null)?.room_id ||
            (result as { room_id?: string; id?: string } | null)?.id;
        setJoinCode("");
        setMessage("အုပ်စု သို့ ဝင်ပြီးပါပြီ။");
        if (roomId) router.push(`/community/rooms/${roomId}`);
        return;
      }
      // RPC မရှိသေးမှသာ ကုဒ် (room id) ဖြင့် တိုက်ရိုက် insert လုပ်သည်။
      if (!isMissingRpc(error)) throw error;
      const { error: insertError } = await supabase.from("py_community_members")
        .insert({ room_id: code, user_id: userId, role: "member" });
      if (insertError && !insertError.message.toLowerCase().includes("duplicate")) {
        throw insertError;
      }
      setJoinCode("");
      setMessage("အုပ်စု သို့ ဝင်ပြီးပါပြီ။");
      router.push(`/community/rooms/${code}`);
    } catch {
      setMessage("ကုဒ်ဖြင့် အုပ်စု ဝင်မရပါ။ ကုဒ် မှန်/မမှန် စစ်ပါ။");
    }
  }

  async function saveProfile(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setSaving(true); setMessage("");
    const { error } = await supabase.from("profiles").upsert({ id: userId, full_name: name.trim(), phone, address: address.trim() });
    setMessage(error ? "အချက်အလက် သိမ်းမရပါ။ " + error.message : "ကိုယ်ရေးအချက်အလက် သိမ်းဆည်းပြီးပါပြီ။"); setSaving(false);
  }

  function chooseAvatar(file: File | null) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setMessage("ဓာတ်ပုံဖိုင်ကိုသာ ရွေးချယ်ပါ။");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setMessage("Profile ပုံသည် 10MB ထက် မကျော်ရပါ။");
      return;
    }
    if (avatarPreview) URL.revokeObjectURL(avatarPreview);
    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
    setMessage("");
  }

  async function uploadAvatar() {
    if (!avatarFile || !userId || avatarUploading) return;
    setAvatarUploading(true);
    setMessage("");
    const ext = avatarFile.name.split(".").pop()?.toLowerCase() || "jpg";
    const path = `profiles/${userId}/avatar-${crypto.randomUUID()}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from("py-community-media")
      .upload(path, avatarFile, { contentType: avatarFile.type, upsert: false });

    if (uploadError) {
      setMessage("Profile ပုံတင်မရပါ။ " + uploadError.message);
      setAvatarUploading(false);
      return;
    }

    const { error: updateError } = await supabase
      .from("profiles")
      .update({ avatar_path: path })
      .eq("id", userId);

    if (updateError) {
      setMessage("ပုံတင်ပြီးပါပြီ။ Profile သိမ်းမရပါ။ " + updateError.message);
      setAvatarUploading(false);
      return;
    }

    const { data } = await supabase.storage
      .from("py-community-media")
      .createSignedUrl(path, 3600);

    setAvatarUrl(data?.signedUrl || "");
    if (avatarPreview) URL.revokeObjectURL(avatarPreview);
    setAvatarPreview("");
    setAvatarFile(null);
    setMessage("Profile ပုံ ပြောင်းလဲပြီးပါပြီ။");
    setAvatarUploading(false);
  }

  async function changePassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setSaving(true); setMessage("");
    if (newPassword.length < 8) { setMessage("Password အသစ် အနည်းဆုံး ၈ လုံး ရှိရပါမယ်။"); setSaving(false); return; }
    if (newPassword !== confirmPassword) { setMessage("Password အသစ်နှစ်ခု မတူပါ။"); setSaving(false); return; }
    const { error: loginError } = await supabase.auth.signInWithPassword({ email: authEmail, password: currentPassword });
    if (loginError) { setMessage("လက်ရှိ Password မှားနေပါတယ်။"); setSaving(false); return; }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    setMessage(error ? "Password ပြောင်းမရပါ။ " + error.message : "Password အသစ် ပြောင်းပြီးပါပြီ။");
    if (!error) { setCurrentPassword(""); setNewPassword(""); setConfirmPassword(""); }
    setSaving(false);
  }

  async function logout() { if (!window.confirm("အကောင့်မှ ထွက်မှာ သေချာပါသလား။")) return; await supabase.auth.signOut(); router.replace("/login"); router.refresh(); }

  if (loading) return <OwlLoader className="min-h-screen" />;
  return (
    <main className="min-h-screen bg-[#fffdf9] px-3 py-4 pb-28 text-[#302326] sm:px-4">
      <div className="mx-auto max-w-3xl space-y-4">
        <header className="flex items-center gap-2">
          <Link href="/account" aria-label="အကောင့်သို့ ပြန်သွားရန်" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#eadcc5] bg-white text-base font-bold text-[#791e30]">←</Link>
          <h1 className="text-xl font-bold text-[#791e30]">⚙️ ဆက်တင်</h1>
        </header>

        {message && <p className="rounded-xl border border-[#e2c17d] bg-[#fff6e5] p-3 text-sm text-[#791e30]">{message}</p>}

        <section className="rounded-2xl border border-[#eadcc5] bg-white p-4 shadow-sm">
          <h2 className="mb-1 text-lg font-bold text-[#791e30]">ဆက်သွယ်ရေး ဆက်တင်</h2>
          <label className="flex items-center gap-2 border-b border-[#f1e8dd] py-2">
            <span className="min-w-0 flex-1 text-sm leading-snug">🔔 ဖုန်း အသိပေးချက်</span>
            <input
              type="checkbox"
              checked={pushOn}
              disabled={pushBusy}
              onChange={() => void togglePush()}
              aria-label="ဖုန်း အသိပေးချက် ဖွင့်/ပိတ်"
              className="h-5 w-5 shrink-0 accent-[#791e30]"
            />
          </label>
          <label className="flex items-center gap-2 border-b border-[#f1e8dd] py-2">
            <span className="min-w-0 flex-1 text-sm leading-snug">🦉 ဇီးကွက်အသံ</span>
            <input
              type="checkbox"
              checked={owlSoundEnabled}
              onChange={toggleOwlSound}
              aria-label="ဇီးကွက်အသံ ဖွင့်/ပိတ်"
              className="h-5 w-5 shrink-0 accent-[#791e30]"
            />
          </label>
          {pushNote && <p className="py-1 text-xs text-stone-500">{pushNote}</p>}
          {([
            ["show_last_seen", "လိုင်းပေါ်ရှိမှု ပြရန်"],
            ["show_read_receipts", "ဖတ်ပြီးကြောင်း ✓✓ ပြရန်"],
            ["show_profile_photo", "ကိုယ်ပိုင်ဓာတ်ပုံ ပြရန်"],
          ] as [keyof typeof privacy, string][]).map(([field, label]) => (
            <label key={field} className="flex items-center gap-2 border-b border-[#f1e8dd] py-2 last:border-0">
              <span className="min-w-0 flex-1 text-sm leading-snug">{label}</span>
              <input type="checkbox" checked={privacy[field]} onChange={() => void togglePrivacy(field)} className="h-5 w-5 shrink-0 accent-[#791e30]" />
            </label>
          ))}
          <p className="mb-1 mt-3 text-sm font-bold text-[#791e30]">🚫 ပိတ်ဆို့ထားသူများ ({blockedUsers.length})</p>
          {blockedUsers.length === 0
            ? <p className="py-1 text-sm text-stone-500">ပိတ်ဆို့ထားသူ မရှိသေးပါ။</p>
            : blockedUsers.map((blocked) => (
              <div key={blocked.id} className="flex items-center gap-2 py-1">
                <span className="flex-1 truncate text-sm">{blocked.name}</span>
                <button type="button" onClick={() => void unblockUser(blocked.id)} className="rounded-lg bg-[#fff5e8] px-3 py-1 text-sm font-bold text-[#791e30]">ဖြုတ်ရန်</button>
              </div>
            ))}
          <p className="mb-1 mt-3 text-sm font-bold text-[#791e30]">🔗 ဖိတ်ခေါ်ကုဒ်ဖြင့် အုပ်စု ဝင်ရန်</p>
          <div className="flex gap-2">
            <input value={joinCode} onChange={(e) => setJoinCode(e.target.value)} placeholder="ဖိတ်ခေါ်ကုဒ် ထည့်ပါ" className="min-w-0 flex-1 rounded-xl border border-[#eadcc8] bg-[#fffaf5] px-3 py-2 text-sm outline-none" />
            <button type="button" onClick={() => void joinGroupByCode()} className="rounded-xl bg-[#791e30] px-3 py-2 text-sm font-bold text-white">ဝင်ရန်</button>
          </div>
        </section>

        <section className="rounded-2xl border border-[#eadcc5] bg-white p-4 shadow-sm">
          <h2 className="mb-3 text-lg font-bold text-[#791e30]">အကောင့်ဆက်တင်များ</h2>
          <div className="mb-4 flex flex-col items-center gap-3 rounded-xl bg-[#fffaf3] p-4">
            <img src={avatarPreview || avatarUrl || "/pyinsara-logo.jpg"} alt="Profile ပုံ" className="h-24 w-24 rounded-full border-2 border-[#b99558] bg-white object-cover"/>
            <input ref={avatarInputRef} type="file" accept="image/*" className="hidden" onChange={e => chooseAvatar(e.target.files?.[0] || null)}/>
            <button type="button" onClick={() => avatarInputRef.current?.click()} className="rounded-lg border border-[#b99558] px-4 py-2 text-sm font-bold text-[#791e30]">Gallery မှ Profile ပုံရွေးရန်</button>
            {avatarFile && <><p className="text-xs text-stone-500">{avatarFile.name}</p><button type="button" disabled={avatarUploading} onClick={() => void uploadAvatar()} className="rounded-lg bg-[#791e30] px-5 py-2 text-sm font-bold text-white disabled:opacity-50">{avatarUploading ? "တင်နေသည်..." : "Profile ပုံ သိမ်းမည်"}</button></>}
          </div>
          <form onSubmit={saveProfile} className="space-y-3"><label className="block text-sm">အမည်<input required value={name} onChange={e => setName(e.target.value)} className="mt-1 w-full rounded-lg border p-3"/></label><label className="block text-sm">ဖုန်းနံပါတ်<input value={phone} readOnly className="mt-1 w-full rounded-lg border bg-stone-50 p-3 text-stone-500"/></label><label className="block text-sm">နေရပ်လိပ်စာ<textarea required value={address} onChange={e => setAddress(e.target.value)} className="mt-1 w-full rounded-lg border p-3"/></label><button disabled={saving} className="w-full rounded-xl bg-[#791e30] p-3 font-bold text-white">{saving ? "သိမ်းဆည်းနေသည်..." : "ကိုယ်ရေးအချက်အလက် သိမ်းမည်"}</button></form>
          <div className="my-4 border-t border-[#eadcc5]"/><h3 className="mb-3 font-bold text-[#791e30]">Password ပြောင်းရန်</h3><form onSubmit={changePassword} className="space-y-3"><input type="password" required value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} placeholder="လက်ရှိ Password" className="w-full rounded-lg border p-3"/><input type="password" required value={newPassword} onChange={e => setNewPassword(e.target.value)} placeholder="Password အသစ် (အနည်းဆုံး ၈ လုံး)" className="w-full rounded-lg border p-3"/><input type="password" required value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} placeholder="Password အသစ် ထပ်ထည့်ပါ" className="w-full rounded-lg border p-3"/><button disabled={saving} className="w-full rounded-xl border border-[#b99558] p-3 font-bold text-[#791e30]">Password ပြောင်းမည်</button></form>
          <div className="my-4 border-t border-[#eadcc5]"/>
          <button type="button" onClick={logout} className="w-full rounded-xl border border-red-300 bg-white p-3 font-bold text-red-700">အကောင့်မှ ထွက်မည်</button>
        </section>
      </div>
    </main>
  );
}
