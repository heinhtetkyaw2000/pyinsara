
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

export default function AdminRecoveryPage() {
  const [requests, setRequests] = useState<RecoveryRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [busyId, setBusyId] = useState("");

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setMessage("");

    const { data, error } = await supabase
      .from("admin_recovery_requests")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      setMessage(error.message);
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
    setMessage("");

    const { error } = await supabase
      .from("admin_recovery_requests")
      .update({
        status,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", id);

    if (error) {
      setMessage(error.message);
    } else {
      await loadRequests();
    }

    setBusyId("");
  }  const statusLabel = {
    pending: "စောင့်ဆိုင်းဆဲ",
    approved: "အတည်ပြုပြီး",
    rejected: "ပယ်ချပြီး",
    completed: "ပြီးဆုံး",
  };

  return (
    <main className="mx-auto max-w-5xl p-4 sm:p-6">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-[#791e30]">
            Admin Recovery
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            Password Recovery တောင်းဆိုချက်များ
          </p>
        </div>

        <button
          onClick={loadRequests}
          className="rounded-xl border border-[#b99558] px-4 py-2 text-sm font-bold text-[#791e30]"
        >
          ပြန်စစ်မည်
        </button>
      </div>

      {message && (
        <p className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">
          {message}
        </p>
      )}

      {loading ? (
        <p className="py-10 text-center text-[#791e30]">
          စစ်ဆေးနေပါသည်...
        </p>
      ) : requests.length === 0 ? (
        <p className="rounded-2xl bg-white p-8 text-center text-gray-500">
          Recovery တောင်းဆိုချက် မရှိသေးပါ။
        </p>
      ) : (
        <div className="space-y-4">
          {requests.map((item) => (
            <section
              key={item.id}
              className="rounded-2xl border border-[#b99558]/30 bg-white p-4 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold text-[#302326]">
                  {item.phone}
                </p>

                <span className="rounded-full bg-[#f7f1e8] px-3 py-1 text-sm text-[#791e30]">
                  {statusLabel[item.status]}
                </span>
              </div>

              <p className="mt-2 text-xs text-gray-500">
                တောင်းဆိုချိန်:{" "}
                {new Date(item.created_at).toLocaleString("my-MM")}
              </p>

              {item.status === "pending" && (
                <div className="mt-4 flex gap-2">
                  <button
                    disabled={busyId === item.id}
                    onClick={() => updateStatus(item.id, "approved")}
                    className="rounded-lg bg-green-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
                  >
                    အတည်ပြုမည်
                  </button>

                  <button
                    disabled={busyId === item.id}
                    onClick={() => updateStatus(item.id, "rejected")}
                    className="rounded-lg bg-red-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
                  >
                    ပယ်ချမည်
                  </button>
                </div>
              )}

              {item.status === "approved" && (
                <button
                  disabled={busyId === item.id}
                  onClick={() => updateStatus(item.id, "completed")}
                  className="mt-4 rounded-lg bg-[#791e30] px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
                >
                  ပြီးဆုံးကြောင်း မှတ်သားမည်
                </button>
              )}
            </section>
          ))}
        </div>
      )}
    </main>
  );
}
