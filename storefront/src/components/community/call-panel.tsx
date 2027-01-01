"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import OwlBackground from "@/components/community/owl-background";

type Call = {
  id: string;
  call_type: "voice" | "video";
  started_by: string;
  status: string;
};

export default function CallPanel({
  roomId,
  userId,
  roomType,
  inline = false,
}: {
  roomId: string;
  userId: string;
  roomType: string;
  inline?: boolean;
}) {
  const [call, setCall] = useState<Call | null>(null);
  const [incoming, setIncoming] = useState<Call | null>(null);
  const [otherUser, setOtherUser] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [muted, setMuted] = useState(false);
  const [connectedAt, setConnectedAt] = useState<number | null>(null);
  const [durationSecs, setDurationSecs] = useState(0);
  const [cameraOff, setCameraOff] = useState(false);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localRef = useRef<MediaStream | null>(null);
  const remoteRef = useRef<MediaStream | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const callRef = useRef<Call | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const otherRef = useRef("");
  // Phase 3: 45s ring timeout (outgoing auto-cancel + incoming auto-dismiss).
  const ringTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const incomingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const incomingTimerForRef = useRef("");
  const answeredRef = useRef(false);
  const dismissedIncomingRef = useRef<Set<string>>(new Set());

  const setCurrentCall = (value: Call | null) => {
    callRef.current = value;
    setCall(value);
  };

  const cleanup = useCallback(() => {
    if (ringTimerRef.current) clearTimeout(ringTimerRef.current);
    if (incomingTimerRef.current) clearTimeout(incomingTimerRef.current);
    ringTimerRef.current = null;
    incomingTimerRef.current = null;
    incomingTimerForRef.current = "";
    answeredRef.current = false;
    pcRef.current?.close();
    pcRef.current = null;
    localRef.current?.getTracks().forEach((track) => track.stop());
    remoteRef.current?.getTracks().forEach((track) => track.stop());
    localRef.current = null;
    remoteRef.current = null;
    setLocalStream(null);
    setRemoteStream(null);
    setCurrentCall(null);
    setIncoming(null);
    setOtherUser("");
    otherRef.current = "";
    setMuted(false);
    setCameraOff(false);
    setConnectedAt(null);
    setDurationSecs(0);
    pendingIceRef.current = [];
  }, []);

  useEffect(() => {
    if (!connectedAt) return;
    const timer = setInterval(() => {
      setDurationSecs(Math.floor((Date.now() - connectedAt) / 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, [connectedAt]);

  const flushPendingIce = useCallback(async () => {
    const pc = pcRef.current;
    if (!pc || !pc.remoteDescription) return;
    const queued = pendingIceRef.current;
    pendingIceRef.current = [];
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(candidate);
      } catch {}
    }
  }, []);

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
  }, [remoteStream]);

  const getOtherUser = async (callId: string) => {
    const { data, error } = await supabase
      .from("py_community_call_participants")
      .select("user_id")
      .eq("call_id", callId);

    if (error) throw error;

    const other = (data || []).find((item) => item.user_id !== userId)?.user_id;
    if (!other) throw new Error("အခြား ခေါ်ဆိုမှု အဖွဲ့ဝင် မတွေ့ပါ။");

    otherRef.current = other;
    setOtherUser(other);
    return other;
  };

  const sendSignal = async (
    callId: string,
    recipientId: string,
    type: string,
    signalData: unknown
  ) => {
    const { error } = await supabase
      .from("py_community_call_signals")
      .insert({
        call_id: callId,
        sender_id: userId,
        recipient_id: recipientId,
        signal_type: type,
        signal_data: signalData,
      });

    if (error) throw error;
  };

  const createPeer = async (
    callId: string,
    recipientId: string,
    type: "voice" | "video"
  ) => {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: type === "video",
    });

    localRef.current = stream;
    setLocalStream(stream);

    const remote = new MediaStream();
    remoteRef.current = remote;
    setRemoteStream(remote);

    const pc = new RTCPeerConnection({
      iceServers: [
        { urls: "stun:stun.l.google.com:19302" },
        { urls: "stun:stun1.l.google.com:19302" },
      ],
    });

    pcRef.current = pc;

    stream.getTracks().forEach((track) => pc.addTrack(track, stream));

    pc.ontrack = (event) => {
      event.streams[0]?.getTracks().forEach((track) => {
        if (!remote.getTracks().some((existing) => existing.id === track.id)) {
          remote.addTrack(track);
        }
      });
      setRemoteStream(remote);
    };

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        void sendSignal(
          callId,
          recipientId,
          "ice-candidate",
          event.candidate.toJSON()
        ).catch((err) => setError(err.message));
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "connected") {
        answeredRef.current = true;
        if (ringTimerRef.current) clearTimeout(ringTimerRef.current);
        setConnectedAt((previous) => previous ?? Date.now());
      }
      if (pc.connectionState === "failed") {
        setError("ခေါ်ဆိုမှု ချိတ်ဆက်မရပါ။ ကွန်ရက် ကို စစ်ဆေးပါ။");
      }
    };

    return pc;
  };

  const refreshIncoming = useCallback(async () => {
    if (!userId) return;

    const { data } = await supabase
      .from("py_community_calls")
      .select("id,call_type,started_by,status")
      .eq("room_id", roomId)
      .in("status", ["ringing", "active"])
      .order("started_at", { ascending: false })
      .limit(5);

    for (const item of data || []) {
      const { data: participant } = await supabase
        .from("py_community_call_participants")
        .select("status")
        .eq("call_id", item.id)
        .eq("user_id", userId)
        .maybeSingle();

      if (!participant) continue;

      const found = item as Call;

      if (
        found.status === "ringing" &&
        found.started_by !== userId &&
        participant.status === "ringing" &&
        !dismissedIncomingRef.current.has(found.id)
      ) {
        setIncoming(found);
        return;
      }

      if (
        found.status === "active" &&
        participant.status === "joined" &&
        found.started_by === userId
      ) {
        setCurrentCall(found);
        return;
      }
    }
  }, [roomId, userId]);

  useEffect(() => {
    void refreshIncoming();

    const channel = supabase
      .channel(`py-call-room-${roomId}-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "py_community_calls",
          filter: `room_id=eq.${roomId}`,
        },
        () => void refreshIncoming()
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "py_community_call_signals",
          filter: `recipient_id=eq.${userId}`,
        },
        (payload) => {
          const signal = payload.new as {
            call_id: string;
            sender_id: string;
            signal_type: string;
            signal_data: RTCSessionDescriptionInit | RTCIceCandidateInit;
          };

          if (signal.call_id !== callRef.current?.id) return;

          if (signal.signal_type === "ice-candidate") {
            const pc = pcRef.current;
            if (!pc || !pc.remoteDescription) {
              pendingIceRef.current.push(
                signal.signal_data as RTCIceCandidateInit
              );
              return;
            }
          }

          const pc = pcRef.current;
          if (!pc) return;

          void (async () => {
            try {
              if (signal.signal_type === "answer") {
                answeredRef.current = true;
                if (ringTimerRef.current) clearTimeout(ringTimerRef.current);
                await pc.setRemoteDescription(
                  signal.signal_data as RTCSessionDescriptionInit
                );
                setConnectedAt((previous) => previous ?? Date.now());
                await flushPendingIce();
              }

              if (signal.signal_type === "ice-candidate") {
                await pc.addIceCandidate(
                  signal.signal_data as RTCIceCandidateInit
                );
              }

              if (signal.signal_type === "hangup") cleanup();
            } catch (err) {
              setError(err instanceof Error ? err.message : "ခေါ်ဆိုမှု အချက်ပြအမှား");
            }
          })();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
      cleanup();
    };
  }, [roomId, userId, refreshIncoming, cleanup, flushPendingIce]);

  // Outgoing ring timeout: nobody answered within 45s -> cancel like a
  // hangup, record the call as missed (fall back to ended if the live
  // status constraint does not know 'missed' yet), and tell the caller.
  const handleRingTimeout = useCallback(async (callId: string) => {
    if (callRef.current?.id !== callId || answeredRef.current) return;
    try {
      if (otherRef.current) {
        await sendSignal(callId, otherRef.current, "hangup", {}).catch(() => {});
      }
      await supabase
        .from("py_community_call_participants")
        .update({ status: "left", left_at: new Date().toISOString() })
        .eq("call_id", callId)
        .eq("user_id", userId);
      const { error: missedError } = await supabase
        .from("py_community_calls")
        .update({ status: "missed", ended_at: new Date().toISOString() })
        .eq("id", callId);
      if (missedError) {
        await supabase
          .from("py_community_calls")
          .update({ status: "ended", ended_at: new Date().toISOString() })
          .eq("id", callId);
      }
    } catch {}
    cleanup();
    setError("တစ်ဖက်လူ မကိုင်ပါ။ ခေါ်ဆိုမှု ကို အလိုအလျောက် ရပ်လိုက်ပါပြီ။");
    // sendSignal is stable enough for this panel's lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cleanup, userId]);

  // Incoming ring timeout: dismiss locally after 45s so a stale ringing
  // call does not block the screen forever. Participant status update is
  // tolerant ('missed' may not exist in the live constraint yet); the
  // dismissed set stops realtime refresh from re-showing it either way.
  useEffect(() => {
    if (!incoming) {
      if (incomingTimerRef.current) clearTimeout(incomingTimerRef.current);
      incomingTimerRef.current = null;
      incomingTimerForRef.current = "";
      return;
    }
    if (incomingTimerForRef.current === incoming.id) return;
    if (incomingTimerRef.current) clearTimeout(incomingTimerRef.current);
    incomingTimerForRef.current = incoming.id;
    const incomingId = incoming.id;
    incomingTimerRef.current = setTimeout(() => {
      dismissedIncomingRef.current.add(incomingId);
      setIncoming((current) => (current?.id === incomingId ? null : current));
      setError("ဝင်လာသော ခေါ်ဆိုမှု ကို မကိုင်လိုက်ပါ (လွတ်သွားပါသည်)။");
      void (async () => {
        try {
          await supabase
            .from("py_community_call_participants")
            .update({ status: "missed", left_at: new Date().toISOString() })
            .eq("call_id", incomingId)
            .eq("user_id", userId);
        } catch {}
      })();
    }, 45000);
  }, [incoming, userId]);

  async function startCall(type: "voice" | "video") {
    if (roomType !== "direct" || busy) return;

    setBusy(true);
    setError("");

    try {
      const { data, error } = await supabase.rpc(
        "py_community_start_call",
        {
          p_room_id: roomId,
          p_call_type: type,
        }
      );

      if (error) throw error;

      const callId = data as string;
      const newCall: Call = {
        id: callId,
        call_type: type,
        started_by: userId,
        status: "ringing",
      };

      setCurrentCall(newCall);
      answeredRef.current = false;
      if (ringTimerRef.current) clearTimeout(ringTimerRef.current);
      ringTimerRef.current = setTimeout(() => {
        void handleRingTimeout(callId);
      }, 45000);

      const recipient = await getOtherUser(callId);
      const pc = await createPeer(callId, recipient, type);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      await sendSignal(callId, recipient, "offer", offer);
    } catch (err) {
      cleanup();
      setError(err instanceof Error ? err.message : "ခေါ်ဆိုမှု စတင်မရပါ။");
    } finally {
      setBusy(false);
    }
  }

  async function answerCall() {
    if (!incoming || busy) return;

    setBusy(true);
    setError("");

    try {
      const current = incoming;
      if (incomingTimerRef.current) clearTimeout(incomingTimerRef.current);
      incomingTimerRef.current = null;
      incomingTimerForRef.current = "";
      answeredRef.current = true;
      setCurrentCall(current);
      setIncoming(null);

      const recipient = await getOtherUser(current.id);
      const pc = await createPeer(current.id, recipient, current.call_type);

      const { data: offers, error: offerError } = await supabase
        .from("py_community_call_signals")
        .select("signal_data")
        .eq("call_id", current.id)
        .eq("signal_type", "offer")
        .eq("sender_id", recipient)
        .eq("recipient_id", userId)
        .order("created_at", { ascending: false })
        .limit(1);

      if (offerError) throw offerError;
      if (!offers?.length) throw new Error("ခေါ်ဆိုမှု ဖိတ်ခေါ်ချက် မတွေ့ပါ။");

      await pc.setRemoteDescription(
        offers[0].signal_data as RTCSessionDescriptionInit
      );
      await flushPendingIce();

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      await sendSignal(current.id, recipient, "answer", answer);
      setConnectedAt((previous) => previous ?? Date.now());

      const { error: participantError } = await supabase
        .from("py_community_call_participants")
        .update({ status: "joined", joined_at: new Date().toISOString() })
        .eq("call_id", current.id)
        .eq("user_id", userId);

      if (participantError) throw participantError;

      await supabase
        .from("py_community_calls")
        .update({ status: "active", answered_at: new Date().toISOString() })
        .eq("id", current.id);
    } catch (err) {
      cleanup();
      setError(err instanceof Error ? err.message : "ခေါ်ဆိုမှု လက်ခံမရပါ။");
    } finally {
      setBusy(false);
    }
  }

  async function rejectCall() {
    if (!incoming) return;
    if (incomingTimerRef.current) clearTimeout(incomingTimerRef.current);
    incomingTimerRef.current = null;
    incomingTimerForRef.current = "";

    try {
      await sendSignal(incoming.id, incoming.started_by, "hangup", {});
    } catch {}

    await supabase
      .from("py_community_call_participants")
      .update({ status: "rejected", left_at: new Date().toISOString() })
      .eq("call_id", incoming.id)
      .eq("user_id", userId);

    await supabase
      .from("py_community_calls")
      .update({ status: "rejected", ended_at: new Date().toISOString() })
      .eq("id", incoming.id);

    setIncoming(null);
  }

  async function endCall() {
    const current = callRef.current;
    if (!current) return;

    try {
      if (otherRef.current) {
        await sendSignal(current.id, otherRef.current, "hangup", {});
      }

      await supabase
        .from("py_community_call_participants")
        .update({ status: "left", left_at: new Date().toISOString() })
        .eq("call_id", current.id)
        .eq("user_id", userId);

      await supabase
        .from("py_community_calls")
        .update({ status: "ended", ended_at: new Date().toISOString() })
        .eq("id", current.id);
    } finally {
      cleanup();
    }
  }

  function toggleMute() {
    const next = !muted;
    localRef.current?.getAudioTracks().forEach((track) => {
      track.enabled = !next;
    });
    setMuted(next);
  }

  function toggleCamera() {
    const next = !cameraOff;
    localRef.current?.getVideoTracks().forEach((track) => {
      track.enabled = !next;
    });
    setCameraOff(next);
  }

  if (roomType !== "direct") return null;

  return (
    <>
      <div className={inline ? "flex shrink-0 items-center gap-1.5" : "flex gap-2 px-3 py-2"}>
        <button
          type="button"
          title="အသံခေါ်ဆိုရန်"
          aria-label="အသံခေါ်ဆိုရန်"
          disabled={busy || !!call || !!incoming}
          onClick={() => void startCall("voice")}
          className={`flex shrink-0 items-center justify-center rounded-full border border-[#b99558] bg-white text-[#791e30] disabled:opacity-40 ${inline ? "h-9 w-9 text-lg" : "h-10 w-10 text-xl"}`}
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true">
            <path d="M6.62 10.79a15.05 15.05 0 0 0 6.59 6.59l2.2-2.2a1 1 0 0 1 1.02-.24c1.12.37 2.33.56 3.57.56.55 0 1 .45 1 1V20c0 .55-.45 1-1 1C10.61 21 3 13.39 3 4c0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.24.19 2.45.56 3.57a1 1 0 0 1-.25 1.02z" />
          </svg>
        </button>
        <button
          type="button"
          title="ဗီဒီယိုခေါ်ဆိုရန်"
          aria-label="ဗီဒီယိုခေါ်ဆိုရန်"
          disabled={busy || !!call || !!incoming}
          onClick={() => void startCall("video")}
          className={`flex shrink-0 items-center justify-center rounded-full bg-[#791e30] text-[#e2c17d] disabled:opacity-40 ${inline ? "h-9 w-9" : "h-10 w-10"}`}
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true">
            <path d="M17 10.5V7a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3.5l5 5v-13z" />
          </svg>
        </button>
      </div>

      {error && (
        <div className="mx-3 mb-2 rounded-xl bg-red-50 p-2 text-xs text-red-700">
          {error}
        </div>
      )}

      {incoming && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-5">
          <div className="relative w-full max-w-sm overflow-hidden rounded-3xl border border-[#b99558] bg-[#fffaf5] p-7 text-center shadow-2xl">
            <OwlBackground />
            <div className="relative z-10">
              <div className="text-6xl">🦉</div>
              <h2 className="mt-4 text-xl font-bold text-[#791e30]">
                {incoming.call_type === "video" ? "ဗီဒီယိုခေါ်ဆိုရန်" : "အသံခေါ်ဆိုရန်"}
              </h2>
              <p className="mt-2 text-sm text-stone-600">
                ဝင်လာသော ခေါ်ဆိုမှု ကို လက်ခံမလား။
              </p>
              <div className="mt-7 flex gap-3">
                <button
                  onClick={() => void rejectCall()}
                  className="flex-1 rounded-xl bg-stone-200 p-3 font-bold text-stone-700"
                >
                  ငြင်းမည်
                </button>
                <button
                  disabled={busy}
                  onClick={() => void answerCall()}
                  className="flex-1 rounded-xl bg-[#791e30] p-3 font-bold text-white disabled:opacity-50"
                >
                  လက်ခံမည်
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {call && (
        <div className="fixed inset-0 z-[80] flex flex-col items-center justify-center overflow-hidden bg-[#302326] text-white">
          <OwlBackground />
          <div className="relative z-10 flex w-full flex-1 flex-col items-center justify-center gap-5 p-5">
            {call.call_type === "video" ? (
              <div className="relative flex h-[65vh] w-full max-w-2xl items-center justify-center overflow-hidden rounded-3xl border border-[#b99558]/50 bg-black">
                {remoteStream ? (
                  <video
                    ref={remoteVideoRef}
                    autoPlay
                    playsInline
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="text-center">
                    <div className="text-6xl">🦉</div>
                    <p className="mt-3 text-[#e2c17d]">တစ်ဖက်လူ ချိတ်ဆက်နေသည်...</p>
                  </div>
                )}
                {localStream && (
                  <video
                    ref={localVideoRef}
                    autoPlay
                    muted
                    playsInline
                    className="absolute bottom-3 right-3 h-28 w-24 rounded-xl border border-[#e2c17d] bg-black object-cover"
                  />
                )}
              </div>
            ) : (
              <>
                <div className="flex h-36 w-36 items-center justify-center rounded-full border border-[#e2c17d] bg-[#791e30] text-7xl shadow-xl">
                  🦉
                </div>
                {remoteStream && (
                  <audio
                    autoPlay
                    ref={(element) => {
                      if (element) element.srcObject = remoteStream;
                    }}
                  />
                )}
                <p className="text-[#e2c17d]">အသံခေါ်ဆိုမှု ချိတ်ဆက်နေသည်...</p>
              </>
            )}

            <p className="text-sm text-[#f2dcae]">
              {connectedAt
                ? `Call ချိတ်ဆက်ပြီး · ${String(Math.floor(durationSecs / 60)).padStart(2, "0")}:${String(durationSecs % 60).padStart(2, "0")}`
                : call.status === "active"
                  ? "ခေါ်ဆိုမှု ချိတ်ဆက်ပြီး"
                  : "ခေါ်ဆိုနေသည်..."}
            </p>
          </div>

          <div className="relative z-10 flex w-full justify-center gap-4 p-7">
            <button
              onClick={toggleMute}
              className="rounded-full bg-white/15 px-5 py-4 font-bold"
            >
              {muted ? "🔇" : "🎙️"}
            </button>
            {call.call_type === "video" && (
              <button
                onClick={toggleCamera}
                className="rounded-full bg-white/15 px-5 py-4 font-bold"
              >
                {cameraOff ? "📷" : "🎥"}
              </button>
            )}
            <button
              onClick={() => void endCall()}
              className="rounded-full bg-red-600 px-7 py-4 font-bold"
            >
              ☎ ဖုန်းချမည်
            </button>
          </div>
        </div>
      )}
    </>
  );
}
