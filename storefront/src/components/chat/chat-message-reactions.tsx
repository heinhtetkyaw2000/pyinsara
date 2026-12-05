"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

const reactions = [
  { key: "love", name: "Love", image: "/owls/love.webp" },
  { key: "funny", name: "Funny", image: "/owls/funny.webp" },
  { key: "sad", name: "Sad", image: "/owls/sad.webp" },
  { key: "wow", name: "Wow", image: "/owls/wow.webp" },
  { key: "angry", name: "Angry", image: "/owls/angry.webp" },
  { key: "thanks", name: "Thanks", image: "/owls/thanks.webp" },
] as const;

type ReactionRow = {
  id: string;
  user_id: string;
  reaction: string;
};

export default function ChatMessageReactions({
  messageId,
}: {
  messageId: string;
}) {
  const [userId, setUserId] = useState("");
  const [rows, setRows] = useState<ReactionRow[]>([]);
  const [busy, setBusy] = useState(false);

  const loadReactions = useCallback(async () => {
    const { data } = await supabase
      .from("chat_message_reactions")
      .select("id,user_id,reaction")
      .eq("message_id", messageId);

    if (data) setRows(data as ReactionRow[]);
  }, [messageId]);

  useEffect(() => {
    let active = true;

    async function start() {
      const { data } = await supabase.auth.getUser();
      if (active && data.user) setUserId(data.user.id);
      await loadReactions();
    }

    start();

    const channel = supabase
      .channel(`chat-reactions-${messageId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "chat_message_reactions",
          filter: `message_id=eq.${messageId}`,
        },
        () => {
          if (active) loadReactions();
        }
      )
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [messageId, loadReactions]);

  async function chooseReaction(key: string) {
    if (!userId || busy) return;

    setBusy(true);

    const existing = rows.find((row) => row.user_id === userId);

    if (existing?.reaction === key) {
      const { error } = await supabase
        .from("chat_message_reactions")
        .delete()
        .eq("message_id", messageId)
        .eq("user_id", userId);

      if (!error) {
        setRows((current) =>
          current.filter((row) => row.user_id !== userId)
        );
      }
    } else {
      const { error } = await supabase
        .from("chat_message_reactions")
        .upsert(
          {
            message_id: messageId,
            user_id: userId,
            reaction: key,
          },
          { onConflict: "message_id,user_id" }
        );

      if (!error) await loadReactions();
    }

    setBusy(false);
  }

  return (
    <div className="mt-2 flex flex-wrap items-center gap-1">
      {reactions.map((item) => {
        const count = rows.filter(
          (row) => row.reaction === item.key
        ).length;
        const selected = rows.some(
          (row) => row.user_id === userId && row.reaction === item.key
        );

        return (
          <button
            key={item.key}
            type="button"
            title={item.name}
            disabled={!userId || busy}
            onClick={() => chooseReaction(item.key)}
            className={`relative flex h-9 min-w-9 items-center justify-center rounded-full border-2 bg-white p-0.5 transition ${
              selected
                ? "border-[#B99558] shadow-[0_0_0_2px_#E2C17D]"
                : "border-[#E8DDD5]"
            } disabled:opacity-60`}
          >
            <img
              src={item.image}
              alt={item.name}
              className="h-7 w-7 rounded-full object-contain"
            />
            {count > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#861D2B] px-1 text-[9px] font-bold text-white">
                {count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
