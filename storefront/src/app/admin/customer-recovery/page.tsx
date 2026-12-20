"use client";


import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type RecoveryRequest = {
  id: string;
  phone: string;
  status: "pending" | "approved" | "rejected" | "completed";
  admin_note: string | null;
  created_at: string;
  reviewed_at: string | null;
};

export default function CustomerRecoveryPage() {
  const [requests, setRequests] = useState<RecoveryRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [issued, setIssued] = useState<{ customerCode: string | null; temporaryPassword: string } | null>(null);

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setError("");

    const { data, error } = await supabase
      .from("customer_recovery_requests")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      setError(error.message);
    } else {
      setRequests((data || []) as RecoveryRequest[]);
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  async function updateStatus(
    id: string,
    status: RecoveryRequest["status"]
  ) {
    setBusyId(id);
    setError("");

    const { error } = await supabase
      .from("customer_recovery_requests")
      .update({
        status,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", id);

    if (error) {
      setError(error.message);
    } else {
      await loadRequests();
    }

    setBusyId("");
  }

  async function issueTemporaryPassword(id: string) {
    if (!confirm("ဤ Customer အတွက် ယာယီ Password ထုတ်ပေးမည်မှာ သေချာပါသလား။")) return;
    setBusyId(id); setError(""); setIssued(null);
    try {
      const response = await fetch("/api/admin/customer-recovery/issue", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId: id }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "ယာယီ Password ထုတ်မရပါ။");
      setIssued({ customerCode: result.customerCode, temporaryPassword: result.temporaryPassword });
      await loadRequests();
    } catch (e) { setError(e instanceof Error ? e.message : "ယာယီ Password ထုတ်မရပါ။"); }
    finally { setBusyId(""); }
  }

  const pendingCount = requests.filter(
    (item) => item.status === "pending"
  ).length;

  function statusLabel(status: RecoveryRequest["status"]) {
    const labels = {
      pending: "စစ်ဆေးရန်",
      approved: "အတည်ပြုပြီး",
      rejected: "ပယ်ချပြီး",
      completed: "ပြီးဆုံး",
    };

    return labels[status];
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-6">
      <div className="mb-6 flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-[#791e30]">
            Customer Recovery
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            Customer Password ပြန်လည်ရယူရန် တောင်းဆိုချက်များ
          </p>
        </div>

        <button
          onClick={loadRequests}
          className="rounded-lg border border-[#b99558] px-3 py-2 text-sm font-bold text-[#791e30]"
        >
          ပြန်စစ်မည်
        </button>
      </div>

      <div className="mb-5 rounded-xl border border-[#b99558]/40 bg-white p-4">
        <p className="text-sm text-gray-500">စစ်ဆေးရန် ကျန်ရှိ</p>
        <p className="mt-1 text-2xl font-extrabold text-[#791e30]">
          {pendingCount}
        </p>
      </div>

      {error && (
        <p className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>
      )}
      {issued && (
        <div className="mb-5 rounded-2xl border-2 border-[#b99558] bg-white p-4">
          <p className="font-bold text-[#791e30]">ယာယီ Password ထုတ်ပေးပြီးပါပြီ။</p>
          <p className="mt-2 text-sm">Customer Code: <b>{issued.customerCode || "မတွေ့ပါ"}</b></p>
          <p className="mt-1 break-all text-sm">ယာယီ Password: <b>{issued.temporaryPassword}</b></p>
          <button onClick={() => void navigator.clipboard.writeText(`Customer Code: ${issued.customerCode || ""}\nTemporary Password: ${issued.temporaryPassword}`)} className="mt-3 rounded-lg bg-[#791e30] px-4 py-2 text-sm font-bold text-white">Copy ကူးရန်</button>
          <p className="mt-2 text-xs text-stone-500">ဤ Password ကို တစ်ကြိမ်သာ ပြသထားပါသည်။ Customer သည် Login ဝင်ပြီး Password အသစ်ပြောင်းရပါမည်။</p>
        </div>
      )}

      {loading ? (
        <p className="py-10 text-center text-gray-500">
          Loading...
        </p>
      ) : requests.length === 0 ? (
        <div className="rounded-xl bg-white p-8 text-center text-gray-500">
          Recovery တောင်းဆိုချက် မရှိသေးပါ။
        </div>
      ) : (
        <div className="space-y-4">
          {requests.map((item) => (
            <article
              key={item.id}
              className="rounded-2xl border border-[#b99558]/30 bg-white p-4 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold text-[#302326]">
                  {item.phone}
                </p>

                <span className="rounded-full bg-[#f7f1e8] px-3 py-1 text-xs font-bold text-[#791e30]">
                  {statusLabel(item.status)}
                </span>
              </div>

              <p className="mt-2 text-xs text-gray-500">
                တောင်းဆိုချိန် -{" "}
                {new Date(item.created_at).toLocaleString("my-MM")}
              </p>

              {item.admin_note && (
                <p className="mt-2 text-sm text-gray-600">
                  မှတ်ချက် - {item.admin_note}
                </p>
              )}

              {item.status === "pending" && (
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    disabled={busyId === item.id}
                    onClick={() => updateStatus(item.id, "approved")}
                    className="rounded-lg bg-green-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
                  >
                    Approve
                  </button>

                  <button
                    disabled={busyId === item.id}
                    onClick={() => updateStatus(item.id, "rejected")}
                    className="rounded-lg bg-red-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
                  >
                    Reject
                  </button>
                </div>
              )}

              {item.status === "approved" && (
                <button
                  disabled={busyId === item.id}
                  onClick={() => void issueTemporaryPassword(item.id)}
                  className="mt-4 rounded-lg bg-[#791e30] px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
                >
                  {busyId === item.id ? "ထုတ်ပေးနေပါသည်..." : "ယာယီ Password ထုတ်ပေးရန်"}
                </button>
              )}
            </article>
          ))}
        </div>
      )}

      <p className="mt-6 rounded-xl bg-amber-50 p-3 text-xs leading-6 text-amber-800">
        ဖုန်းနံပါတ်နှင့် အကောင့်ပိုင်ရှင်ဖြစ်ကြောင်း အရင်စစ်ဆေးပါ။ ယာယီ Password ကို Admin က တစ်ကြိမ်ထုတ်ပေးနိုင်ပြီး Customer Login ဝင်သည့်အခါ Password အသစ်ပြောင်းရန် တောင်းဆိုမည်။
      </p>
    </main>
  );
}
