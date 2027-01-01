"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import OwlLoader from "@/components/owl-loader";

type Settings = {
  cod_enabled: boolean;
  wallet_enabled: boolean;
  transfer_account_name: string;
  transfer_account_holder: string;
  transfer_account_number: string;
  transfer_qr_url: string;
  transfer_instructions: string;
};

const initialSettings: Settings = {
  cod_enabled: true,
  wallet_enabled: true,
  transfer_account_name: "",
  transfer_account_holder: "",
  transfer_account_number: "",
  transfer_qr_url: "",
  transfer_instructions: "",
};

type AdminCheck = "admin" | "denied" | "error";

// Admin စစ်ဆေးမှုကို is_admin() RPC ဖြင့်သာ လုပ်သည် (Admin Login နှင့် တူညီသည်)။
// admin_users table ကို တိုက်ရိုက်ဖတ်ခြင်းသည် RLS ကြောင့် Admin ကိုယ်တိုင်ပင်
// ဖတ်မရနိုင်သောကြောင့် fallback အဖြစ်သာ သုံးသည်။ နှစ်ခုစလုံး server-side
// စစ်ဆေးမှုများဖြစ်သောကြောင့် တစ်ခုခု အောင်မြင်လျှင် Admin ဖြစ်သည်။
async function checkAdmin(userId: string): Promise<AdminCheck> {
  const { data: isAdmin, error: rpcError } =
    await supabase.rpc("is_admin");

  if (!rpcError && isAdmin === true) return "admin";

  const { data: admin, error: tableError } = await supabase
    .from("admin_users")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();

  if (!tableError && admin) return "admin";

  // RPC က အဖြေအတိအကျ ပြန်ပေးပြီး Admin မဟုတ်ဟု ဆိုလျှင် ငြင်းပယ်သည်။
  // နှစ်ခုစလုံး error ဖြစ်မှသာ ထပ်ကြိုးစားရန် ပြောသည်။
  if (!rpcError) return "denied";
  if (!tableError) return "denied";
  return "error";
}

export default function PaymentSettingsPage() {
  const [settings, setSettings] = useState<Settings>(initialSettings);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [qrFile, setQrFile] = useState<File | null>(null);
  const [qrPreview, setQrPreview] = useState("");
  const [removeQr, setRemoveQr] = useState(false);

  useEffect(() => {
    async function load() {
      setLoading(true);
      setError("");

      const { data: auth } = await supabase.auth.getUser();

      if (!auth.user) {
        setError("စီမံခန့်ခွဲသူ အကောင့်ဖြင့် ဝင်ရောက်ပါ။");
        setLoading(false);
        return;
      }

      const adminCheck = await checkAdmin(auth.user.id);

      if (adminCheck !== "admin") {
        setError(
          adminCheck === "error"
            ? "ခွင့်ပြုချက် စစ်ဆေးမရပါ။ ခဏနေမှ ပြန်ကြိုးစားပါ။"
            : "ဒီစာမျက်နှာကို စီမံခန့်ခွဲသူသာ အသုံးပြုနိုင်ပါသည်။"
        );
        setLoading(false);
        return;
      }

      const { data, error: settingsError } = await supabase
        .from("store_settings")
        .select(
          "cod_enabled,wallet_enabled,transfer_account_name,transfer_account_holder,transfer_account_number,transfer_qr_url,transfer_instructions"
        )
        .eq("id", 1)
        .maybeSingle();

      if (settingsError) {
        setError(settingsError.message);
      } else if (data) {
        setSettings({
          cod_enabled: data.cod_enabled ?? true,
          wallet_enabled: data.wallet_enabled ?? true,
          transfer_account_name: data.transfer_account_name ?? "",
          transfer_account_holder: data.transfer_account_holder ?? "",
          transfer_account_number: data.transfer_account_number ?? "",
          transfer_qr_url: data.transfer_qr_url ?? "",
          transfer_instructions: data.transfer_instructions ?? "",
        });
        setQrPreview(data.transfer_qr_url ?? "");
      }

      setLoading(false);
    }

    void load();
  }, []);

  useEffect(() => {
    return () => {
      if (qrPreview.startsWith("blob:")) {
        URL.revokeObjectURL(qrPreview);
      }
    };
  }, [qrPreview]);

  function update<K extends keyof Settings>(
    key: K,
    value: Settings[K]
  ) {
    setSettings((current) => ({ ...current, [key]: value }));
  }

  function chooseQr(file: File | undefined) {
    if (!file) return;

    setError("");
    setNotice("");

    if (!file.type.startsWith("image/")) {
      setError("ပုံဖိုင်ကိုသာ ရွေးချယ်ပါ။");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setError("ပုံအရွယ်အစား 5MB ထက် မကျော်ရပါ။");
      return;
    }

    const previewUrl = URL.createObjectURL(file);

    setQrPreview((old) => {
      if (old.startsWith("blob:")) URL.revokeObjectURL(old);
      return previewUrl;
    });

    setQrFile(file);
    setRemoveQr(false);
    update("transfer_qr_url", "");
  }

  function clearQr() {
    setQrPreview((old) => {
      if (old.startsWith("blob:")) URL.revokeObjectURL(old);
      return "";
    });

    setQrFile(null);
    setRemoveQr(true);
    update("transfer_qr_url", "");
  }

  async function save() {
    setSaving(true);
    setError("");
    setNotice("");

    try {
      const { data: auth, error: authError } =
        await supabase.auth.getUser();

      if (authError || !auth.user) {
        throw new Error("ဝင်ရောက်ထားခြင်း မရှိပါ။");
      }

      const adminCheck = await checkAdmin(auth.user.id);

      if (adminCheck !== "admin") {
        throw new Error(
          adminCheck === "error"
            ? "ခွင့်ပြုချက် စစ်ဆေးမရပါ။ ခဏနေမှ ပြန်ကြိုးစားပါ။"
            : "စီမံခန့်ခွဲသူ ခွင့်ပြုချက် မရှိပါ။"
        );
      }

      let qrUrl = settings.transfer_qr_url;

      if (qrFile) {
        const extension =
          qrFile.name.split(".").pop()?.toLowerCase() || "jpg";

        const filePath =
          `payment-qr/${Date.now()}-${crypto.randomUUID()}.${extension}`;

        const { error: uploadError } = await supabase.storage
          .from("product-images")
          .upload(filePath, qrFile, {
            cacheControl: "3600",
            upsert: false,
            contentType: qrFile.type,
          });

        if (uploadError) {
          throw new Error(
            "QR ပုံ တင်မရပါ။ " + uploadError.message
          );
        }

        const { data: publicUrl } = supabase.storage
          .from("product-images")
          .getPublicUrl(filePath);

        qrUrl = publicUrl.publicUrl;
      } else if (removeQr) {
        qrUrl = "";
      }

      const { error: saveError } = await supabase
        .from("store_settings")
        .upsert(
          {
            id: 1,
            ...settings,
            transfer_qr_url: qrUrl,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "id" }
        );

      if (saveError) throw saveError;

      setSettings((current) => ({
        ...current,
        transfer_qr_url: qrUrl,
      }));

      setQrFile(null);
      setRemoveQr(false);
      setQrPreview(qrUrl);

      setNotice("ငွေပေးချေမှု ဆက်တင်များ သိမ်းဆည်းပြီးပါပြီ။");

      window.dispatchEvent(
        new Event("pyinsara:data-changed")
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "သိမ်းဆည်းမရပါ။"
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <OwlLoader className="min-h-screen bg-[#F7F1E8]" />
    );
  }

  return (
    <main className="min-h-screen bg-[#F7F1E8] p-3 text-[#302326] sm:p-4">
      <div className="mx-auto max-w-3xl space-y-4">
        <header className="rounded-2xl bg-[#791E30] px-4 py-3 text-white">
          <a href="/admin" className="text-sm text-[#E2C17D]">
            ← စီမံခန့်ခွဲမှု ပင်မ
          </a>

          <h1 className="mt-1 text-xl font-bold">
            ငွေပေးချေမှု ဆက်တင်
          </h1>
        </header>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {notice && (
          <div className="rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-700">
            {notice}
          </div>
        )}

        <section className="space-y-3 rounded-2xl border border-[#B99558]/40 bg-white p-4">
          <h2 className="text-base font-bold text-[#791E30]">
            ငွေပေးချေနည်းလမ်းများ
          </h2>

          <label className="flex w-full items-center gap-3 rounded-xl border p-3">
            <div className="min-w-0 flex-1">
              <p className="font-bold">
                ပစ္စည်းရောက်မှ ငွေချေ (COD)
              </p>
              <p className="mt-1 text-xs text-gray-500">
                ဖောက်သည်က ပစ္စည်းရောက်မှ ပေးချေမည်။
              </p>
            </div>

            <input
              type="checkbox"
              checked={settings.cod_enabled}
              onChange={(e) =>
                update("cod_enabled", e.target.checked)
              }
              className="h-6 w-6 shrink-0 accent-[#791E30]"
            />
          </label>

          <label className="flex w-full items-center gap-3 rounded-xl border p-3">
            <div className="min-w-0 flex-1">
              <p className="font-bold">ပဉ္စရာ ပိုက်ဆံအိတ်</p>
              <p className="mt-1 text-xs text-gray-500">
                ပိုက်ဆံအိတ်ဖြင့် ပေးချေခွင့်ပြုရန်။
              </p>
            </div>

            <input
              type="checkbox"
              checked={settings.wallet_enabled}
              onChange={(e) =>
                update("wallet_enabled", e.target.checked)
              }
              className="h-6 w-6 shrink-0 accent-[#791E30]"
            />
          </label>

          <div className="rounded-xl border border-[#B99558]/40 bg-[#FFFaf5] p-3">
            <p className="font-bold text-[#791E30]">
              ငွေလွှဲပြေစာတင်ရန်
            </p>
            <p className="mt-1 text-xs text-gray-500">
              ငွေရှင်းသည့်နေရာတွင် အမြဲပြသမည်။
            </p>
          </div>
        </section>

        <section className="space-y-3 rounded-2xl border border-[#B99558]/40 bg-white p-4">
          <div>
            <h2 className="text-base font-bold text-[#791E30]">
              ငွေလွှဲအကောင့် အချက်အလက်
            </h2>
          </div>

          <div>
            <label className="mb-1 block text-sm font-bold">
              ဘဏ် / ငွေလွှဲအကောင့် အမည်
            </label>
            <input
              value={settings.transfer_account_name}
              onChange={(e) =>
                update("transfer_account_name", e.target.value)
              }
              placeholder="ဥပမာ - KBZ Pay"
              className="w-full rounded-xl border px-3 py-2.5 outline-none focus:border-[#791E30]"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-bold">
              အကောင့်ပိုင်ရှင်အမည်
            </label>
            <input
              value={settings.transfer_account_holder}
              onChange={(e) =>
                update("transfer_account_holder", e.target.value)
              }
              placeholder="အမည်ထည့်ပါ"
              className="w-full rounded-xl border px-3 py-2.5 outline-none focus:border-[#791E30]"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-bold">
              အကောင့်နံပါတ် / ဖုန်းနံပါတ်
            </label>
            <input
              value={settings.transfer_account_number}
              onChange={(e) =>
                update("transfer_account_number", e.target.value)
              }
              placeholder="ငွေလွှဲရန် နံပါတ်"
              className="w-full rounded-xl border px-3 py-2.5 outline-none focus:border-[#791E30]"
            />
          </div>

          <div className="space-y-3">
            <label className="block text-sm font-bold">
              ငွေလွှဲ QR Code ပုံ
            </label>

            <label className="flex min-h-14 cursor-pointer items-center justify-center rounded-xl border-2 border-dashed border-[#B99558] bg-[#FFFAF5] p-4 text-center font-bold text-[#791E30]">
              <span>＋ ဓာတ်ပုံများထဲမှ QR ပုံရွေးရန်</span>
              <input
                type="file"
                accept="image/*"
                onChange={(e) =>
                  chooseQr(e.target.files?.[0])
                }
                className="hidden"
              />
            </label>

            <p className="text-xs text-gray-400">
              JPG, PNG စသည့် ပုံဖိုင်များကို ရွေးနိုင်သည်။
              အများဆုံး 5MB။
            </p>

            {qrPreview && (
              <div className="rounded-xl border bg-[#FFFAF5] p-3">
                <p className="mb-2 text-xs font-bold text-gray-500">
                  QR ပုံ
                </p>

                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={qrPreview}
                  alt="ငွေလွှဲ QR ပုံ"
                  className="mx-auto max-h-72 max-w-full rounded-lg object-contain"
                />

                <button
                  type="button"
                  onClick={clearQr}
                  className="mt-3 w-full rounded-lg border border-red-200 p-2 text-sm font-bold text-red-600"
                >
                  QR ပုံ ဖယ်ရှားရန်
                </button>
              </div>
            )}

            {!qrPreview && (
              <p className="rounded-xl bg-gray-50 p-4 text-center text-sm text-gray-400">
                QR ပုံ မရွေးရသေးပါ။
              </p>
            )}
          </div>

          <div>
            <label className="mb-1 block text-sm font-bold">
              ငွေလွှဲရန် ညွှန်ကြားချက်
            </label>

            <textarea
              rows={4}
              value={settings.transfer_instructions}
              onChange={(e) =>
                update("transfer_instructions", e.target.value)
              }
              placeholder="ငွေလွှဲပြီးပါက ပြေစာပုံ တင်ပေးပါ။"
              className="w-full rounded-xl border px-3 py-2.5 outline-none focus:border-[#791E30]"
            />
          </div>
        </section>

        <button
          onClick={save}
          disabled={saving}
          className="w-full rounded-xl bg-[#791E30] p-3.5 font-bold text-white shadow-lg disabled:opacity-50"
        >
          {saving
            ? "သိမ်းဆည်းနေသည်..."
            : "ဆက်တင်များ သိမ်းဆည်းမည်"}
        </button>
      </div>
    </main>
  );
}
