"use client";

import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { triggerPush } from "@/lib/push";
import OwlLoader from "@/components/owl-loader";

type Request = {
  id: string;
  request_type: string;
  amount_mmk: number;
  payment_method: string;
  status: string;
  created_at: string;
  admin_note: string | null;
  payout_account_name?: string | null;
  payout_account_number?: string | null;
};

type Transaction = {
  id: string;
  transaction_type: string;
  amount_mmk: number;
  balance_after_mmk: number;
  description: string | null;
  created_at: string;
};

type TransferSettings = {
  transfer_account_name: string;
  transfer_account_holder: string;
  transfer_account_number: string;
  transfer_qr_url: string;
  transfer_instructions: string;
};

type Recipient = {
  id: string;
  full_name: string | null;
  username: string | null;
  customer_code: string | null;
};

// တောင်းဆိုမှု ပမာဏ ကန့်သတ်ချက်များ (client-side စစ်ဆေးမှု)
const MIN_REQUEST_MMK = 1000;
const MAX_REQUEST_MMK = 5_000_000;

const money = (n: number) =>
  new Intl.NumberFormat("en-US").format(Number(n || 0)) + " ကျပ်";

const statusText: Record<string, string> = {
  pending: "စစ်ဆေးဆဲ",
  approved: "အတည်ပြုပြီး",
  rejected: "ငြင်းပယ်ထားသည်",
};

const methodText: Record<string, string> = {
  KPay: "KBZPay",
  KBZPay: "KBZPay",
  WavePay: "WavePay",
  "Bank Transfer": "ဘဏ်ငွေလွှဲ",
};

const transactionText: Record<string, string> = {
  topup: "ငွေဖြည့်သည်",
  withdraw: "ငွေထုတ်သည်",
  refund: "ငွေပြန်အမ်းသည်",
  adjustment: "စီမံခန့်ခွဲသူ ပြင်ဆင်သည်",
  transfer_in: "ငွေလွှဲလက်ခံသည်",
  transfer_out: "ငွေလွှဲထုတ်သည်",
  order: "အမှာစာအတွက် ပေးချေသည်",
  payment: "ငွေပေးချေသည်",
};

// Database မှ English description များကို မြန်မာလို ပြရန်
function descriptionText(t: Transaction) {
  const d = (t.description || "").trim();
  if (!d) return transactionText[t.transaction_type] || t.transaction_type;
  const lower = d.toLowerCase();
  if (/top[- ]?up/.test(lower) && lower.includes("approved")) return "ငွေဖြည့်တောင်းဆိုမှု အတည်ပြုပြီး";
  if (/top[- ]?up/.test(lower)) return "ငွေဖြည့်သည်";
  if (lower.includes("withdraw") && lower.includes("approved")) return "ငွေထုတ်တောင်းဆိုမှု အတည်ပြုပြီး";
  if (lower.includes("withdraw")) return "ငွေထုတ်သည်";
  if (lower.includes("refund")) return "ငွေပြန်အမ်းသည်";
  if (lower.includes("transfer") && (lower.includes("in") || lower.includes("received"))) return "ငွေလွှဲလက်ခံသည်";
  if (lower.includes("transfer")) return "ငွေလွှဲထုတ်သည်";
  if (lower.includes("adjustment")) return "စီမံခန့်ခွဲသူ ပြင်ဆင်သည်";
  if (lower.includes("order") || lower.includes("payment")) return "အမှာစာအတွက် ပေးချေသည်";
  return d.replace(/^Wallet မှ /, "ပိုက်ဆံအိတ်မှ ");
}

// RPC မရှိသေးလျှင် (SQL မပြေးရသေးလျှင်) PostgREST က ပြန်ပေးသော အမှား
function isMissingColumn(error: { code?: string; message?: string } | null, column?: string) {
  if (!error) return false;
  const m = (error.message || "").toLowerCase();
  const generic = error.code === "42703" || error.code === "PGRST204" ||
    m.includes("could not find") || m.includes("schema cache") ||
    (m.includes("column") && m.includes("does not exist"));
  return generic && (!column || m.includes(column.toLowerCase()));
}
function isMissingTable(error: { code?: string; message?: string } | null) {
  if (!error) return false;
  const m = (error.message || "").toLowerCase();
  return error.code === "42P01" || error.code === "PGRST205" ||
    (m.includes("could not find the table") || (m.includes("relation") && m.includes("does not exist")));
}

function isMissingRpc(error: { code?: string; message?: string } | null) {
  if (!error) return false;
  const message = (error.message || "").toLowerCase();
  return (
    error.code === "PGRST202" ||
    message.includes("could not find the function") ||
    message.includes("schema cache")
  );
}

export default function WalletPage() {
  const [user, setUser] = useState<any>(null);
  const [holderName, setHolderName] = useState("");
  const [balance, setBalance] = useState(0);
  const [requests, setRequests] = useState<Request[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [settings, setSettings] = useState<TransferSettings | null>(null);
  const [type, setType] = useState<"topup" | "withdraw">("topup");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("KPay");
  const [reference, setReference] = useState("");
  const [payoutName, setPayoutName] = useState("");
  const [payoutNumber, setPayoutNumber] = useState("");
  const [proof, setProof] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState("");
  const [tab, setTab] = useState("history");

  // ငွေလွှဲရန်
  const [recipientCode, setRecipientCode] = useState("");
  const [recipient, setRecipient] = useState<Recipient | null>(null);
  const [searching, setSearching] = useState(false);
  const [transferAmount, setTransferAmount] = useState("");
  const [transferNote, setTransferNote] = useState("");
  const [transferring, setTransferring] = useState(false);
  const requestGuard = useRef(false);
  const transferGuard = useRef(false);
  const requestIdemRef = useRef<{ fingerprint: string; key: string } | null>(null);
  const transferIdemRef = useRef<{ fingerprint: string; key: string } | null>(null);

  async function loadWallet(uid: string) {
    const [accountResult, requestResult, transactionResult] = await Promise.all([
      supabase.from("wallet_accounts").select("balance_mmk").eq("user_id", uid).maybeSingle(),
      supabase.from("wallet_requests").select("*").eq("user_id", uid).order("created_at", { ascending: false }).limit(30),
      supabase.from("wallet_transactions").select("*").eq("user_id", uid).order("created_at", { ascending: false }).limit(30),
    ]);

    if (accountResult.error) setNotice(accountResult.error.message);
    setBalance(Number(accountResult.data?.balance_mmk || 0));
    setRequests(requestResult.data || []);
    setTransactions(transactionResult.data || []);
  }

  useEffect(() => {
    async function init() {
      const { data } = await supabase.auth.getUser();
      if (data.user) {
        setUser(data.user);
        await loadWallet(data.user.id);

        // ပိုင်ရှင်အမည် (မရလျှင် အထွေထွေအမည် ပြမည်)
        try {
          const { data: profile } = await supabase
            .from("profiles")
            .select("full_name")
            .eq("id", data.user.id)
            .maybeSingle();
          if (profile?.full_name) setHolderName(profile.full_name);
        } catch {}

        // ငွေဖြည့်ရန် လွှဲရမည့်အကောင့် (column မရှိသေးလျှင် ကျော်သွားမည်)
        try {
          const { data: storeSettings, error } = await supabase
            .from("store_settings")
            .select(
              "transfer_account_name,transfer_account_holder,transfer_account_number,transfer_qr_url,transfer_instructions"
            )
            .eq("id", 1)
            .maybeSingle();
          if (!error && storeSettings) {
            setSettings({
              transfer_account_name: storeSettings.transfer_account_name || "",
              transfer_account_holder: storeSettings.transfer_account_holder || "",
              transfer_account_number: storeSettings.transfer_account_number || "",
              transfer_qr_url: storeSettings.transfer_qr_url || "",
              transfer_instructions: storeSettings.transfer_instructions || "",
            });
          }
        } catch {}
      }
      setLoading(false);
    }
    init();
  }, []);

  async function copyText(value: string) {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setNotice("ကူးယူပြီးပါပြီ။");
    } catch {
      setNotice("ကူးယူ၍ မရပါ။ ကိုယ်တိုင် မှတ်သားပေးပါ။");
    }
  }

  async function submitRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!user || requestGuard.current) return;

    const value = Number(amount);
    if (!Number.isSafeInteger(value) || value <= 0) {
      setNotice("ငွေပမာဏကို မှန်ကန်စွာ ထည့်ပါ။");
      return;
    }
    if (value < MIN_REQUEST_MMK) {
      setNotice(`အနည်းဆုံး ${money(MIN_REQUEST_MMK)} ဖြစ်ရပါမယ်။`);
      return;
    }
    if (value > MAX_REQUEST_MMK) {
      setNotice(`တစ်ကြိမ်လျှင် အများဆုံး ${money(MAX_REQUEST_MMK)} သာ တောင်းဆိုနိုင်ပါသည်။`);
      return;
    }

    if (type === "withdraw") {
      if (value > balance) {
        setNotice("Wallet လက်ကျန်ငွေ မလုံလောက်ပါ။");
        return;
      }
      if (!payoutName.trim() || !payoutNumber.trim()) {
        setNotice("ငွေလက်ခံမည့်သူ အမည်နှင့် နံပါတ်ကို ဖြည့်ပါ။");
        return;
      }
    }

    if (type === "topup" && !proof) {
      setNotice("ငွေလွှဲအထောက်အထား ပုံတင်ပေးပါ။");
      return;
    }

    // Idempotency key per request intent; same intent retry reuses it.
    const fingerprint = JSON.stringify({
      type, value, method, reference: reference.trim(),
      payoutName: payoutName.trim(), payoutNumber: payoutNumber.trim(),
    });
    if (requestIdemRef.current?.fingerprint !== fingerprint) {
      requestIdemRef.current = { fingerprint, key: crypto.randomUUID() };
    }
    const idemKey = requestIdemRef.current.key;

    requestGuard.current = true;
    setSubmitting(true);
    setNotice("");

    let proofPath: string | null = null;

    if (proof && type === "topup") {
      if (!["image/jpeg", "image/png", "image/webp"].includes(proof.type) || proof.size > 5 * 1024 * 1024) {
        setNotice("JPG, PNG, WebP ပုံသာရပြီး 5MB အောက် ဖြစ်ရပါမယ်။");
        requestGuard.current = false;
        setSubmitting(false);
        return;
      }

      const ext = proof.name.split(".").pop() || "jpg";
      proofPath = `${user.id}/${idemKey}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from("wallet-proofs")
        .upload(proofPath, proof, { contentType: proof.type, upsert: true });

      if (uploadError) {
        setNotice(uploadError.message);
        requestGuard.current = false;
        setSubmitting(false);
        return;
      }
    }

    const baseRow = {
      user_id: user.id,
      request_type: type,
      amount_mmk: value,
      payment_method: method,
      reference_number: reference.trim() || null,
      proof_path: proofPath,
      status: "pending",
    };

    const insertRow: Record<string, unknown> =
      type === "withdraw"
        ? { ...baseRow, payout_account_name: payoutName.trim(), payout_account_number: payoutNumber.trim() }
        : baseRow;

    // Insert with idempotency_key; strip only columns proven missing.
    // Withdraw payout fallback runs ONLY on payout column-missing errors,
    // never on arbitrary errors (which could double-insert).
    let row: Record<string, unknown> = { ...insertRow, idempotency_key: idemKey };
    let error: { code?: string; message?: string } | null = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      const res = await supabase.from("wallet_requests").insert(row as never);
      error = res.error;
      if (!error) break;
      if (isMissingColumn(error, "idempotency_key") && "idempotency_key" in row) {
        const { idempotency_key: _dropped, ...rest } = row;
        row = rest;
        continue;
      }
      if (type === "withdraw" &&
          (isMissingColumn(error, "payout_account_name") ||
           isMissingColumn(error, "payout_account_number")) &&
          ("payout_account_name" in row || "payout_account_number" in row)) {
        const payoutText = `ငွေလက်ခံသူ: ${payoutName.trim()} / ${payoutNumber.trim()}`;
        const { payout_account_name: _n, payout_account_number: _num, ...rest } = row;
        row = {
          ...rest,
          reference_number: baseRow.reference_number
            ? `${payoutText} | ${baseRow.reference_number}`
            : payoutText,
        };
        continue;
      }
      break;
    }
    const alreadyRecorded = error?.code === "23505";

    if (error && !alreadyRecorded) {
      if (proofPath) await supabase.storage.from("wallet-proofs").remove([proofPath]);
      setNotice(error.message || "တောင်းဆိုမှု တင်မရပါ။ ထပ်ကြိုးစားပါ။");
    } else {
      if (!alreadyRecorded) triggerPush({ kind: "wallet-request" });
      requestIdemRef.current = null;
      setNotice(alreadyRecorded
        ? "ဤတောင်းဆိုမှုကို တင်ထားပြီးဖြစ်သည်။ စီမံခန့်ခွဲသူ စစ်ဆေးပေးပါမည်။"
        : "တောင်းဆိုမှု တင်ပြီးပါပြီ။ စီမံခန့်ခွဲသူ စစ်ဆေးပေးပါမည်။");
      setAmount("");
      setReference("");
      setPayoutName("");
      setPayoutNumber("");
      setProof(null);
      await loadWallet(user.id);
      setTab("history");
    }

    requestGuard.current = false;
    setSubmitting(false);
  }

  async function searchRecipient() {
    if (!user) return;
    const code = recipientCode.trim();
    if (!code) {
      setNotice("ဖောက်သည်ကုဒ်ကို ထည့်ပါ။");
      return;
    }
    setSearching(true);
    setNotice("");
    setRecipient(null);

    // % နှင့် _ ကို wildcard အဖြစ် မသုံးမိစေရန်
    const escaped = code.replace(/[%_\\]/g, "\\$&");
    const { data, error } = await supabase
      .from("profiles")
      .select("id,full_name,username,customer_code")
      .ilike("customer_code", escaped)
      .neq("id", user.id)
      .limit(1)
      .maybeSingle();

    setSearching(false);
    if (error) {
      setNotice("ရှာဖွေ၍ မရပါ။ ထပ်ကြိုးစားပါ။");
    } else if (!data) {
      setNotice("ထိုဖောက်သည်ကုဒ်ဖြင့် အကောင့် မတွေ့ပါ။ ကုဒ်ကို ပြန်စစ်ပါ။");
    } else {
      setRecipient(data as Recipient);
    }
  }

  async function submitTransfer(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !recipient || transferGuard.current) return;

    const value = Number(transferAmount);
    if (!Number.isSafeInteger(value) || value <= 0) {
      setNotice("ငွေပမာဏကို မှန်ကန်စွာ ထည့်ပါ။");
      return;
    }
    if (value > balance) {
      setNotice("Wallet လက်ကျန်ငွေ မလုံလောက်ပါ။");
      return;
    }

    const recipientName =
      recipient.full_name || recipient.username || recipient.customer_code || "";
    const confirmed = window.confirm(
      `${recipientName} (${recipient.customer_code || ""}) ထံသို့ ${money(value)} လွှဲမှာ သေချာပါသလား။ လွှဲပြီးလျှင် ပြန်ရုပ်၍ မရပါ။`
    );
    if (!confirmed) return;

    const fingerprint = JSON.stringify({
      to: recipient.id, value, note: transferNote.trim(),
    });
    if (transferIdemRef.current?.fingerprint !== fingerprint) {
      transferIdemRef.current = { fingerprint, key: crypto.randomUUID() };
    }
    const idemKey = transferIdemRef.current.key;

    transferGuard.current = true;
    setTransferring(true);
    setNotice("");

    // Claim this transfer intent before the RPC. Table may not exist yet
    // (tolerant); a unique violation means this intent was already claimed.
    // Schema (p0 migration): py_idempotency_keys(key PK, user_id, kind).
    let claimColumn = "key";
    let claim = await supabase.from("py_idempotency_keys").insert({
      key: idemKey, user_id: user.id, kind: "wallet_transfer",
    } as never);
    if (claim.error && isMissingColumn(claim.error)) {
      claimColumn = "idempotency_key";
      claim = await supabase.from("py_idempotency_keys").insert({
        idempotency_key: idemKey, user_id: user.id, scope: "wallet_transfer",
      } as never);
      if (claim.error && isMissingColumn(claim.error)) {
        claim = await supabase.from("py_idempotency_keys")
          .insert({ idempotency_key: idemKey } as never);
      }
    }
    if (claim.error && claim.error.code === "23505") {
      transferGuard.current = false;
      setTransferring(false);
      setNotice("ဤငွေလွှဲမှုကို လုပ်ဆောင်ထားပြီးဖြစ်နိုင်ပါသည်။ မှတ်တမ်းကို အရင်စစ်ပါ။");
      await loadWallet(user.id);
      return;
    }
    const claimed = !claim.error;
    if (claim.error && !isMissingTable(claim.error)) {
      transferGuard.current = false;
      setTransferring(false);
      setNotice("ငွေလွှဲ၍ မရပါ။ ထပ်ကြိုးစားပါ။");
      return;
    }

    const { data, error } = await supabase.rpc("py_wallet_transfer", {
      p_to_user: recipient.id,
      p_amount: value,
      p_note: transferNote.trim() || null,
    });

    transferGuard.current = false;
    setTransferring(false);

    if (error) {
      // Definite RPC rejection (not a lost response): release the claim
      // so the user can retry the same intent.
      const ambiguous = /fetch|network|failed to fetch/i.test(error.message || "");
      if (claimed && !ambiguous) {
        await supabase.from("py_idempotency_keys").delete().eq(claimColumn, idemKey);
        transferIdemRef.current = null;
      }
      setNotice(
        isMissingRpc(error)
          ? "ငွေလွှဲစနစ်ကို မကြာမီ ရရှိနိုင်ပါမည်။ စီမံခန့်ခွဲသူထံ ဆက်သွယ်ပါ။"
          : error.message
      );
      return;
    }
    transferIdemRef.current = null;

    if (data?.success) {
      setNotice(
        `${recipientName} ထံသို့ ${money(value)} လွှဲပြီးပါပြီ။ လက်ကျန်ငွေ ${money(data.balance_mmk)}`
      );
      setTransferAmount("");
      setTransferNote("");
      setRecipient(null);
      setRecipientCode("");
      await loadWallet(user.id);
      setTab("history");
    } else {
      setNotice("ငွေလွှဲ၍ မရပါ။ ထပ်ကြိုးစားပါ။");
    }
  }

  if (loading) {
    return <OwlLoader className="min-h-screen bg-[#faf7f1]" />;
  }

  if (!user) {
    return (
      <main className="min-h-screen grid place-items-center bg-[#faf7f1] p-5">
        <div className="bg-white border border-[#eadbb8] rounded-3xl p-9 text-center max-w-sm w-full shadow-xl">
          <div className="text-5xl text-[#bd9856]">✦</div>
          <h1 className="text-3xl font-black text-[#791e30] mt-4">ပဉ္စရာ ပိုက်ဆံအိတ်</h1>
          <p className="text-gray-500 mt-3">ပိုက်ဆံအိတ် အသုံးပြုရန် အကောင့်ဝင်ပါ။</p>
          <a href="/login" className="block mt-6 bg-[#791e30] text-white rounded-xl py-3 font-bold">အကောင့်ဝင်ရန်</a>
        </div>
      </main>
    );
  }

  const hasDestination = Boolean(
    settings &&
      (settings.transfer_account_name ||
        settings.transfer_account_holder ||
        settings.transfer_account_number ||
        settings.transfer_qr_url)
  );

  return (
    <main className="min-h-screen w-full max-w-full overflow-x-clip bg-[#f7f4ed] text-[#34282b] pb-24">
      <header className="max-w-full overflow-x-clip bg-gradient-to-br from-[#541522] via-[#791e30] to-[#9e3943] text-white">
        <div className="mx-auto w-full min-w-0 max-w-6xl px-4 sm:px-5 pt-5 sm:pt-7 pb-8 sm:pb-10">
          <a href="/" className="text-xs text-[#efd69f] font-bold">← ပင်မစာမျက်နှာ</a>
          <div className="mt-5 sm:mt-6 flex min-w-0 justify-between items-start gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-[10px] tracking-[.12em] text-[#edcf8c]">သင့်ငွေ · သင့်ထိန်းချုပ်မှု</div>
              <h1 className="text-3xl sm:text-4xl font-black mt-2 break-words">ပဉ္စရာ <span className="text-[#edcf8c]">ပိုက်ဆံအိတ်</span></h1>
              <p className="text-white/65 text-sm mt-2">သင့်ငွေကြေးကို တစ်နေရာတည်းတွင် စီမံခန့်ခွဲပါ။</p>
            </div>
            <div className="w-12 h-12 shrink-0 rounded-2xl bg-white/10 border border-white/20 text-[#f0d18d] text-3xl flex items-center justify-center">♧</div>
          </div>
          <div className="mt-5 sm:mt-6 w-full min-w-0 max-w-xl rounded-[1.75rem] p-5 sm:p-7 border border-[#e2c17d]/50 ring-1 ring-white/10 bg-gradient-to-br from-[#8b3440] via-[#791e30] to-[#541522] shadow-2xl relative overflow-hidden">
            <div className="pointer-events-none absolute -right-10 -top-14 w-48 h-48 rounded-full border border-[#edcf8c]/20" />
            <div className="pointer-events-none absolute -right-2 -top-6 w-32 h-32 rounded-full border border-[#edcf8c]/20" />
            <div className="relative">
              <div className="flex justify-between items-center">
                <span className="rounded-full border border-[#e2c17d]/50 bg-white/10 px-3 py-1 text-[11px] font-bold tracking-widest text-[#efd69f]">လက်ကျန်ငွေ</span>
                <span className="text-[#edcf8c] text-2xl">✦</span>
              </div>
              <div className="text-[2rem] leading-tight sm:text-5xl font-black mt-4 sm:mt-5 break-words tabular-nums">{money(balance)}</div>
              <div className="flex min-w-0 justify-between items-end gap-3 mt-6 sm:mt-8 border-t border-white/15 pt-4">
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] text-white/50">ပိုင်ရှင်</div>
                  <div className="font-bold mt-1 truncate">{holderName || "ပဉ္စရာ ဖောက်သည်"}</div>
                </div>
                <div className="text-[#edcf8c] font-black tracking-widest text-sm">ပဉ္စရာ</div>
              </div>
            </div>
          </div>
          <div className="grid w-full min-w-0 grid-cols-3 gap-2 sm:gap-3 max-w-xl mt-3" role="tablist" aria-label="ပိုက်ဆံအိတ် လုပ်ဆောင်ချက်များ">
            {([
              { key: "topup", icon: "＋", label: "ငွေဖြည့်ရန်", active: tab === "request" && type === "topup", onClick: () => { if (tab === "request" && type === "topup") setTab("history"); else { setType("topup"); setTab("request"); } } },
              { key: "withdraw", icon: "↗", label: "ငွေထုတ်ရန်", active: tab === "request" && type === "withdraw", onClick: () => { if (tab === "request" && type === "withdraw") setTab("history"); else { setType("withdraw"); setTab("request"); } } },
              { key: "transfer", icon: "⇄", label: "ငွေလွှဲရန်", active: tab === "transfer", onClick: () => setTab(tab === "transfer" ? "history" : "transfer") },
            ] as const).map(action => (
              <button
                key={action.key}
                type="button"
                role="tab"
                aria-selected={action.active}
                onClick={action.onClick}
                className={`flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 min-w-0 rounded-2xl px-1.5 py-3 sm:py-3.5 text-[13px] sm:text-base backdrop-blur transition active:scale-[.98] ${action.active ? "bg-gradient-to-b from-[#f0d79b] to-[#e2c17d] text-[#541522] font-black shadow-lg ring-2 ring-white/70" : "bg-white/10 border border-white/25 text-white font-bold hover:bg-white/20"}`}
              >
                <span className="text-base sm:text-lg leading-none">{action.icon}</span>{action.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      <div className="mx-auto w-full min-w-0 max-w-6xl px-4 sm:px-5 -mt-5">
        {notice && <div className="mb-4 rounded-2xl bg-[#fff8ea] border border-[#e2c17d]/70 p-4 text-sm leading-6 text-[#6b4e12] shadow-sm">{notice}</div>}

        {tab === "transfer" ? (
          <section className="mx-auto mt-1 w-full min-w-0 max-w-2xl bg-white rounded-[1.75rem] border border-[#eee5d6] shadow-sm shadow-[#541522]/5 p-5 sm:p-7">
            <button type="button" onClick={() => setTab("history")} className="mb-4 rounded-full border border-[#e2c17d] bg-[#fffaf0] px-3.5 py-1.5 text-xs font-bold text-[#791e30]">← မှတ်တမ်း</button>
            <h2 className="text-xl font-black text-[#791e30]">အခြားဖောက်သည်ထံ ငွေလွှဲရန်</h2>
            <p className="text-xs text-gray-400 mt-2">ငွေလက်ခံမည့်သူ၏ ဖောက်သည်ကုဒ်ဖြင့် ရှာဖွေပါ။ လက်ကျန်ငွေ {money(balance)}</p>

            <div className="mt-6">
              <label className="block text-sm font-bold mb-2">ဖောက်သည်ကုဒ်</label>
              <div className="flex gap-2">
                <input
                  value={recipientCode}
                  onChange={e => { setRecipientCode(e.target.value); setRecipient(null); }}
                  placeholder="ဥပမာ - PYI-0001"
                  className="min-w-0 flex-1 rounded-xl border border-[#e9dfd0] bg-[#fcfaf6] p-4 outline-none transition focus:border-[#b58b4a] focus:ring-2 focus:ring-[#e2c17d]/40"
                />
                <button
                  type="button"
                  disabled={searching}
                  onClick={searchRecipient}
                  className="shrink-0 rounded-xl bg-[#791e30] px-5 font-bold text-white disabled:opacity-50"
                >
                  {searching ? "ရှာနေသည်..." : "ရှာရန်"}
                </button>
              </div>
            </div>

            {recipient && (
              <form onSubmit={submitTransfer} className="space-y-5 mt-6">
                <div className="rounded-2xl border border-[#e9cc8c] bg-[#fffaf0] p-4">
                  <div className="text-xs text-gray-500">ငွေလက်ခံမည့်သူ</div>
                  <div className="font-black text-[#791e30] mt-1">
                    {recipient.full_name || recipient.username || "အမည်မရှိ"}
                  </div>
                  <div className="text-xs text-gray-500 mt-1">
                    {recipient.customer_code}
                    {recipient.username ? ` · @${recipient.username}` : ""}
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-bold mb-2">လွှဲမည့်ငွေပမာဏ (ကျပ်)</label>
                  <input type="number" min="1" step="1" required value={transferAmount} onChange={e => setTransferAmount(e.target.value)} placeholder="ဥပမာ - 10000" className="w-full rounded-xl border border-[#e9dfd0] bg-[#fcfaf6] p-4 outline-none transition focus:border-[#b58b4a] focus:ring-2 focus:ring-[#e2c17d]/40" />
                </div>

                <div>
                  <label className="block text-sm font-bold mb-2">မှတ်ချက် (မဖြည့်လည်းရသည်)</label>
                  <input value={transferNote} onChange={e => setTransferNote(e.target.value)} placeholder="ငွေလွှဲအကြောင်းရင်း" className="w-full rounded-xl border border-[#e9dfd0] bg-[#fcfaf6] p-4 outline-none transition focus:border-[#b58b4a] focus:ring-2 focus:ring-[#e2c17d]/40" />
                </div>

                <button disabled={transferring} className="w-full rounded-xl bg-gradient-to-r from-[#711b2d] to-[#9a3540] text-white py-4 font-black shadow-lg shadow-[#791e30]/25 transition hover:brightness-110 active:scale-[.99] disabled:opacity-50">
                  {transferring ? "လွှဲနေသည်..." : "ငွေလွှဲမည်  →"}
                </button>
              </form>
            )}
          </section>
        ) : tab === "request" ? (
          <section className="mx-auto mt-1 w-full min-w-0 max-w-2xl bg-white rounded-[1.75rem] border border-[#eee5d6] shadow-sm shadow-[#541522]/5 p-5 sm:p-7">
            <button type="button" onClick={() => setTab("history")} className="mb-4 rounded-full border border-[#e2c17d] bg-[#fffaf0] px-3.5 py-1.5 text-xs font-bold text-[#791e30]">← မှတ်တမ်း</button>
            <h2 className="text-xl font-black text-[#791e30]">{type === "topup" ? "ပိုက်ဆံအိတ် ငွေဖြည့်ရန်" : "ပိုက်ဆံအိတ်မှ ငွေထုတ်ရန်"}</h2>
            <p className="text-xs text-gray-400 mt-2">{type === "topup" ? "အောက်ပါအကောင့်သို့ ငွေလွှဲပြီး အထောက်အထားပုံနှင့် တောင်းဆိုမှု တင်ပါ။" : "ငွေထုတ်ရန် တောင်းဆိုမှုကို စီမံခန့်ခွဲသူက စစ်ဆေးအတည်ပြုပါမည်။"}</p>

            {type === "topup" && (
              <div className="mt-5 space-y-3 rounded-2xl border border-[#eadcc5] bg-[#fffaf5] p-4">
                <h3 className="font-bold text-[#791e30]">ငွေလွှဲရမည့် အချက်အလက်</h3>
                {hasDestination && settings ? (
                  <>
                    {settings.transfer_account_name && (
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs text-gray-500">အကောင့်အမည်</p>
                          <p className="break-words font-semibold">{settings.transfer_account_name}</p>
                        </div>
                        <button type="button" onClick={() => copyText(settings.transfer_account_name)} className="shrink-0 rounded-lg border border-[#b99558] px-3 py-2 text-xs font-bold text-[#791e30]">ကူးယူရန်</button>
                      </div>
                    )}
                    {settings.transfer_account_holder && (
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs text-gray-500">အကောင့်ပိုင်ရှင်</p>
                          <p className="break-words font-semibold">{settings.transfer_account_holder}</p>
                        </div>
                        <button type="button" onClick={() => copyText(settings.transfer_account_holder)} className="shrink-0 rounded-lg border border-[#b99558] px-3 py-2 text-xs font-bold text-[#791e30]">ကူးယူရန်</button>
                      </div>
                    )}
                    {settings.transfer_account_number && (
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs text-gray-500">အကောင့်နံပါတ်</p>
                          <p className="break-all font-bold text-[#791e30]">{settings.transfer_account_number}</p>
                        </div>
                        <button type="button" onClick={() => copyText(settings.transfer_account_number)} className="shrink-0 rounded-lg border border-[#b99558] px-3 py-2 text-xs font-bold text-[#791e30]">ကူးယူရန်</button>
                      </div>
                    )}
                    {settings.transfer_qr_url && (
                      <div className="rounded-xl border bg-white p-3 text-center">
                        <p className="mb-2 text-xs font-bold text-gray-500">ငွေလွှဲ QR Code</p>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={settings.transfer_qr_url} alt="ငွေလွှဲ QR Code" className="mx-auto max-h-64 max-w-full object-contain" />
                      </div>
                    )}
                    {settings.transfer_instructions && (
                      <div className="rounded-lg bg-white p-3 text-sm leading-6">{settings.transfer_instructions}</div>
                    )}
                  </>
                ) : (
                  <p className="text-sm text-amber-700">ငွေလွှဲအချက်အလက် မသတ်မှတ်ရသေးပါ။ စီမံခန့်ခွဲသူထံ ဆက်သွယ်ပါ။</p>
                )}
              </div>
            )}

            <form onSubmit={submitRequest} className="space-y-5 mt-6">
              <div>
                <label className="block text-sm font-bold mb-2">ငွေပမာဏ (ကျပ်)</label>
                <input type="number" min={MIN_REQUEST_MMK} max={MAX_REQUEST_MMK} step="1" required value={amount} onChange={e => setAmount(e.target.value)} placeholder="ဥပမာ - 10000" className="w-full rounded-xl border border-[#e9dfd0] bg-[#fcfaf6] p-4 outline-none transition focus:border-[#b58b4a] focus:ring-2 focus:ring-[#e2c17d]/40" />
                <p className="text-xs text-gray-400 mt-2">အနည်းဆုံး {money(MIN_REQUEST_MMK)} · တစ်ကြိမ်လျှင် အများဆုံး {money(MAX_REQUEST_MMK)}</p>
              </div>

              <div>
                <label className="block text-sm font-bold mb-2">{type === "topup" ? "ငွေလွှဲနည်းလမ်း" : "ငွေလက်ခံနည်းလမ်း"}</label>
                <select value={method} onChange={e => setMethod(e.target.value)} className="w-full rounded-xl border border-[#e9dfd0] bg-[#fcfaf6] p-4 outline-none">
                  <option value="KPay">KBZPay</option>
                  <option value="WavePay">WavePay</option>
                  <option value="Bank Transfer">ဘဏ်ငွေလွှဲ</option>
                </select>
              </div>

              {type === "withdraw" && (
                <>
                  <div>
                    <label className="block text-sm font-bold mb-2">ငွေလက်ခံမည့်သူ အမည်</label>
                    <input required value={payoutName} onChange={e => setPayoutName(e.target.value)} placeholder="အကောင့်ပိုင်ရှင်အမည်" className="w-full rounded-xl border border-[#e9dfd0] bg-[#fcfaf6] p-4 outline-none transition focus:border-[#b58b4a] focus:ring-2 focus:ring-[#e2c17d]/40" />
                  </div>
                  <div>
                    <label className="block text-sm font-bold mb-2">ငွေလက်ခံမည့် နံပါတ်</label>
                    <input required inputMode="tel" value={payoutNumber} onChange={e => setPayoutNumber(e.target.value)} placeholder="ဖုန်း / အကောင့်နံပါတ်" className="w-full rounded-xl border border-[#e9dfd0] bg-[#fcfaf6] p-4 outline-none transition focus:border-[#b58b4a] focus:ring-2 focus:ring-[#e2c17d]/40" />
                  </div>
                </>
              )}

              <div>
                <label className="block text-sm font-bold mb-2">ရည်ညွှန်းနံပါတ် (ရှိပါက)</label>
                <input value={reference} onChange={e => setReference(e.target.value)} placeholder="ငွေလွှဲနံပါတ်" className="w-full rounded-xl border border-[#e9dfd0] bg-[#fcfaf6] p-4 outline-none transition focus:border-[#b58b4a] focus:ring-2 focus:ring-[#e2c17d]/40" />
              </div>

              {type === "topup" && (
                <div>
                  <label className="block text-sm font-bold mb-2">ငွေလွှဲအထောက်အထား</label>
                  <label className="flex flex-col items-center justify-center border-2 border-dashed border-[#d9c49e] bg-[#fcfaf6] rounded-2xl p-7 cursor-pointer hover:bg-[#f8f1e5]">
                    <span className="text-3xl text-[#a47b40]">⇧</span>
                    <span className="font-bold text-sm text-[#791e30] mt-2">{proof ? proof.name : "ပုံရွေးချယ်ရန်"}</span>
                    <span className="text-xs text-gray-400 mt-1">JPG / PNG / WebP · 5MB အောက်</span>
                    <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={e => setProof(e.target.files?.[0] || null)} />
                  </label>
                  {proof && (
                    <div className="mt-3 rounded-xl border border-[#E5D8C8] bg-white p-3">
                      <img src={URL.createObjectURL(proof)} alt="ငွေဖြည့်ပြေစာ အကြိုကြည့်ရန်" className="mx-auto max-h-64 w-auto rounded-lg object-contain" />
                      <p className="mt-2 text-center text-xs text-green-700">{proof.name}</p>
                    </div>
                  )}
                </div>
              )}

              <button disabled={submitting} className="w-full rounded-xl bg-gradient-to-r from-[#711b2d] to-[#9a3540] text-white py-4 font-black shadow-lg shadow-[#791e30]/25 transition hover:brightness-110 active:scale-[.99] disabled:opacity-50">{submitting ? "တင်နေသည်..." : "တောင်းဆိုမှု တင်မည်  →"}</button>
            </form>
          </section>
        ) : (
          <div className="grid min-w-0 lg:grid-cols-2 gap-3 mt-1">
            <section className="min-w-0 max-w-full bg-white rounded-2xl border border-[#eee5d6] shadow-sm shadow-[#541522]/5 p-3">
              <div className="flex justify-between items-center mb-2.5">
                <div>
                  <h2 className="text-base font-black text-[#791e30]">တောင်းဆိုမှု မှတ်တမ်း</h2>
                </div>
                <span className="text-base text-[#bd9856]">◷</span>
              </div>
              <div className="space-y-2">
                {requests.length === 0 && <p className="text-xs text-gray-400 py-4 text-center">တောင်းဆိုမှု မှတ်တမ်း မရှိသေးပါ။</p>}
                {requests.map(r => (
                  <div key={r.id} className="rounded-xl bg-[#fdfbf7] border border-[#f0e9df] px-3 py-2 transition hover:border-[#e2c17d]/70">
                    <div className="flex min-w-0 justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-bold text-[13px] leading-snug">{r.request_type === "topup" ? "＋ ငွေဖြည့် တောင်းဆိုမှု" : "↗ ငွေထုတ် တောင်းဆိုမှု"}</div>
                        <div className="text-[11px] text-gray-400 mt-0.5">{methodText[r.payment_method] || r.payment_method} · {new Date(r.created_at).toLocaleDateString()}</div>
                        {(r.payout_account_name || r.payout_account_number) && (
                          <div className="text-[11px] text-gray-500 mt-0.5">
                            ငွေလက်ခံသူ - {r.payout_account_name || "-"} / {r.payout_account_number || "-"}
                          </div>
                        )}
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="text-base font-black text-[#791e30] tabular-nums whitespace-nowrap">{money(r.amount_mmk)}</div>
                        <span className={`inline-block text-[10px] mt-1 rounded-full px-2 py-0.5 font-bold ${r.status === "approved" ? "bg-green-100 text-green-700" : r.status === "rejected" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-700"}`}>{statusText[r.status] || r.status}</span>
                      </div>
                    </div>
                    {r.admin_note && <p className="text-[11px] text-gray-500 mt-2 border-t pt-1.5">{r.admin_note}</p>}
                  </div>
                ))}
              </div>
            </section>

            <section className="min-w-0 max-w-full bg-white rounded-2xl border border-[#eee5d6] shadow-sm shadow-[#541522]/5 p-3">
              <div className="flex justify-between items-center mb-2.5">
                <div>
                  <h2 className="text-base font-black text-[#791e30]">ငွေကြေး လှုပ်ရှားမှု</h2>
                </div>
                <span className="text-base text-[#bd9856]">⇄</span>
              </div>
              <div className="space-y-2">
                {transactions.length === 0 && <p className="text-xs text-gray-400 py-4 text-center">ငွေကြေးမှတ်တမ်း မရှိသေးပါ။</p>}
                {transactions.map(t => {
                  const amountValue = Number(t.amount_mmk || 0);
                  const incoming =
                    ["topup", "refund", "transfer_in"].includes(t.transaction_type) ||
                    (t.transaction_type === "adjustment" && amountValue >= 0);
                  return (
                    <div key={t.id} className="rounded-xl bg-[#fdfbf7] border border-[#f0e9df] px-3 py-2 flex justify-between gap-3 transition hover:border-[#e2c17d]/70">
                      <div className="min-w-0">
                        <div className="font-bold text-[13px] leading-snug truncate">{descriptionText(t)}</div>
                        <div className="text-[11px] text-gray-400 mt-0.5">{transactionText[t.transaction_type] || t.transaction_type} · {new Date(t.created_at).toLocaleString()}</div>
                        <div className="text-[10px] text-gray-400 mt-0.5">လက်ကျန် {money(t.balance_after_mmk)}</div>
                      </div>
                      <div className={`text-base font-black whitespace-nowrap ${incoming ? "text-green-700" : "text-[#a12d3d]"}`}>{incoming ? "+" : "−"}{money(Math.abs(amountValue))}</div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}
        <p className="text-center text-xs text-gray-400 mt-8">ပဉ္စရာ ပိုက်ဆံအိတ် · လုံခြုံစွာ စစ်ဆေးအတည်ပြုသည်</p>
      </div>
    </main>
  );
}
