"use client";

import OwlLoader from "@/components/owl-loader";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type Admin = {
  user_id: string;
  role: string;
  created_at: string;
  full_name: string | null;
  username: string | null;
  phone: string | null;
};

export default function AdminPermissionsPage() {
  const [admins, setAdmins] = useState<Admin[]>([]);
  const [userId, setUserId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadAdmins = useCallback(async () => {
    setLoading(true);
    setError("");

    const { data, error: adminError } = await supabase
      .from("admin_users")
      .select("user_id,role,created_at")
      .order("created_at", { ascending: true });

    if (adminError) {
      setError(adminError.message);
      setLoading(false);
      return;
    }

    const rows = data || [];
    const ids = rows.map((item) => item.user_id);

    let profiles: {
      id: string;
      full_name: string | null;
      username: string | null;
      phone: string | null;
    }[] = [];

    if (ids.length > 0) {
      const { data: profileData, error: profileError } = await supabase
        .from("profiles")
        .select("id,full_name,username,phone")
        .in("id", ids);

      if (profileError) {
        setError(profileError.message);
      } else {
        profiles = profileData || [];
      }
    }

    setAdmins(
      rows.map((item) => {
        const profile = profiles.find((p) => p.id === item.user_id);
        return {
          ...item,
          full_name: profile?.full_name || null,
          username: profile?.username || null,
          phone: profile?.phone || null,
        };
      })
    );

    setLoading(false);
  }, []);

  useEffect(() => {
    const refreshFromRealtime = () => { void loadAdmins(); };
    window.addEventListener("pyinsara:data-changed", refreshFromRealtime);
    return () => window.removeEventListener("pyinsara:data-changed", refreshFromRealtime);
  }, [loadAdmins]);

  useEffect(() => {
    void loadAdmins();
  }, [loadAdmins]);

  const manageAdmin = async (action: "add" | "remove", targetId: string) => {
    if (!targetId.trim()) {
      setError("User ID ထည့်ပေးပါ။");
      return;
    }

    const message =
      action === "add"
        ? "ဒီ User ကို Admin အဖြစ် ထည့်မှာ သေချာပါသလား။"
        : "ဒီ Admin ကို ဖယ်ရှားမှာ သေချာပါသလား။";

    if (!window.confirm(message)) return;

    setSaving(true);
    setError("");
    setNotice("");

    const { data, error: rpcError } = await supabase.rpc(
      "admin_manage_user",
      {
        p_user_id: targetId.trim(),
        p_action: action,
      }
    );

    if (rpcError) {
      setError(rpcError.message);
    } else {
      setNotice(
        action === "add"
          ? "Admin အသစ် ထည့်ပြီးပါပြီ။"
          : "Admin ကို ဖယ်ရှားပြီးပါပြီ။"
      );
      setUserId("");
      await loadAdmins();
    }

    setSaving(false);
  };

  return (
    <main className="min-h-screen bg-[#F7F1E8] p-4 text-[#302326]">
      <div className="mx-auto max-w-4xl space-y-5">
        <header className="rounded-2xl bg-[#791E30] p-5 text-white">
          <p className="text-sm text-[#E2C17D]">PYINSARA ADMIN</p>
          <h1 className="mt-1 text-2xl font-bold">Admin Permissions</h1>
          <p className="mt-2 text-sm text-white/80">
            Admin စာရင်းနှင့် ဝင်ရောက်ခွင့် စီမံခန့်ခွဲရန်
          </p>
        </header>

        <section className="rounded-2xl border border-[#B99558]/40 bg-white p-4">
          <h2 className="font-bold">Admin အသစ်ထည့်ရန်</h2>
          <p className="mt-1 text-sm text-gray-500">
            ရှိပြီးသား User ၏ Profile ID ကို ထည့်ပါ။
          </p>
          <input
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            placeholder="User UUID"
            className="mt-3 w-full rounded-xl border p-3 text-sm outline-none focus:border-[#791E30]"
          />
          <button
            disabled={saving || !userId.trim()}
            onClick={() => manageAdmin("add", userId)}
            className="mt-3 w-full rounded-xl bg-[#791E30] p-3 font-semibold text-white disabled:opacity-50"
          >
            {saving ? "လုပ်ဆောင်နေသည်..." : "＋ Admin ထည့်မည်"}
          </button>
        </section>

        {error && (
          <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
            {error}
          </p>
        )}
        {notice && (
          <p className="rounded-xl bg-green-50 p-3 text-sm text-green-700">
            {notice}
          </p>
        )}

        <section className="rounded-2xl border border-[#B99558]/40 bg-white p-4">
          <div className="flex items-center justify-between">
            <h2 className="font-bold">လက်ရှိ Admin စာရင်း</h2>
            <span className="rounded-full bg-[#F7F1E8] px-3 py-1 text-sm font-bold">
              {admins.length} Admin
            </span>
          </div>

          {loading ? (
            <OwlLoader className="!min-h-[150px]" />
          ) : admins.length === 0 ? (
            <p className="py-8 text-center text-gray-500">
              Admin စာရင်း မရှိသေးပါ။
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {admins.map((admin) => (
                <article
                  key={admin.user_id}
                  className="rounded-xl border border-gray-200 p-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold">
                        {admin.full_name || admin.username || "အမည်မရှိ"}
                      </p>
                      {admin.username && (
                        <p className="text-sm text-gray-500">
                          @{admin.username}
                        </p>
                      )}
                      {admin.phone && (
                        <p className="text-sm text-gray-500">
                          {admin.phone}
                        </p>
                      )}
                      <p className="mt-2 break-all text-xs text-gray-500">
                        ID: {admin.user_id}
                      </p>
                      <p className="mt-1 text-xs text-[#B99558]">
                        Role: {admin.role}
                      </p>
                    </div>
                    <button
                      disabled={saving || admins.length <= 1}
                      onClick={() => manageAdmin("remove", admin.user_id)}
                      className="shrink-0 rounded-lg border border-red-200 px-3 py-2 text-sm text-red-600 disabled:opacity-40"
                    >
                      ဖယ်ရှား
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          သတိပြုရန် — လက်ရှိစနစ်တွင် Admin အားလုံးသည် Admin လုပ်ဆောင်ချက်
          အပြည့်အဝ ရရှိမည်ဖြစ်သည်။ Role အမည်သည် ယခုအချိန်တွင်
          သီးခြားခွင့်ပြုချက်ကို မကန့်သတ်သေးပါ။
        </div>
      </div>
    </main>
  );
}
