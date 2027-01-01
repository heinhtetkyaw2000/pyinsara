"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";

type TargetType = "message" | "channel";

type ReactionType = {
  code: string;
  label: string;
  sticker_path: string | null;
  sort_order: number;
};

type ReactionRow = {
  id: string;
  user_id: string;
  reaction_code: string;
};

type Props = {
  targetId: string;
  targetType: TargetType;
  userId: string;
};

export default function OwlReactionBar({
  targetId,
  targetType,
  userId,
}: Props) {
  const table =
    targetType === "message"
      ? "py_community_message_reactions"
      : "py_community_channel_reactions";
  const foreignKey = targetType === "message" ? "message_id" : "post_id";

  const [types, setTypes] = useState<ReactionType[]>([]);
  const [reactions, setReactions] = useState<ReactionRow[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [busyCode, setBusyCode] = useState("");
  const [reactionError, setReactionError] = useState("");

  const loadReactions = useCallback(async () => {
    const [{ data: typeData }, { data: reactionData }] = await Promise.all([
      supabase
        .from("py_community_reaction_types")
        .select("code,label,sticker_path,sort_order")
        .eq("is_active", true)
        .order("sort_order", { ascending: true })
        .limit(6),
      supabase
        .from(table)
        .select("id,user_id,reaction_code")
        .eq(foreignKey, targetId),
    ]);

    setTypes((typeData || []) as ReactionType[]);
    setReactions((reactionData || []) as ReactionRow[]);
  }, [foreignKey, table, targetId]);

  useEffect(() => {
    void loadReactions();

    const channel = supabase
      .channel(`owl-reactions-${targetType}-${targetId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table,
          filter: `${foreignKey}=eq.${targetId}`,
        },
        () => void loadReactions()
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [foreignKey, loadReactions, table, targetId, targetType]);

  const reactionDetails = useMemo(
    () =>
      types
        .filter((type) => !!type.sticker_path)
        .map((type) => {
          const matching = reactions.filter(
            (item) => item.reaction_code === type.code
          );
          return {
            ...type,
            count: matching.length,
            mine: matching.some((item) => item.user_id === userId),
          };
        }),
    [reactions, types, userId]
  );

  async function toggleReaction(code: string) {
    if (!userId || busyCode) return;

    setBusyCode(code);
    setReactionError("");

    const existing = reactions.find(
      (item) => item.user_id === userId
    );

    try {
      if (existing?.reaction_code === code) {
        const { error } = await supabase
          .from(table)
          .delete()
          .eq(foreignKey, targetId)
          .eq("user_id", userId);

        if (error) throw error;
      } else {
        const { error } = await supabase.from(table).upsert(
          {
            [foreignKey]: targetId,
            user_id: userId,
            reaction_code: code,
          },
          { onConflict: `${foreignKey},user_id` }
        );

        if (error) throw error;
      }

      await loadReactions();
      setPickerOpen(false);
    } catch (error) {
      setReactionError(
        error instanceof Error ? error.message : "Reaction ပြောင်းလဲမရပါ။"
      );
    } finally {
      setBusyCode("");
    }
  }

  if (!types.length) return null;

  const visibleReactions = reactionDetails.filter(
    (reaction) => reaction.count > 0
  );
  const hasMine = reactions.some((reaction) => reaction.user_id === userId);

  return (
    <div className="relative flex max-w-[45vw] shrink items-center gap-1">
      {visibleReactions.map((reaction) => (
        <button
          key={reaction.code}
          type="button"
          disabled={!!busyCode}
          onClick={() => void toggleReaction(reaction.code)}
          title={reaction.label}
          aria-label={`${reaction.label} ${reaction.count}`}
          className={`inline-flex h-7 items-center gap-1 rounded-full border px-1.5 transition ${
            reaction.mine
              ? "border-[#b99558] bg-[#fff0d0]"
              : "border-[#eadcc8] bg-[#fffaf5]"
          } disabled:opacity-60`}
        >
          <img
            src={reaction.sticker_path || ""}
            alt={reaction.label}
            className="h-5 w-5 object-contain"
          />
          <span className="text-[10px] font-bold tabular-nums text-[#791e30]">
            {reaction.count}
          </span>
        </button>
      ))}

      {!hasMine && <button
        type="button"
        onClick={() => setPickerOpen((open) => !open)}
        aria-expanded={pickerOpen}
        aria-label="Reaction ရွေးရန်"
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#eadcc8] bg-[#fffaf5] text-base font-bold leading-none text-[#791e30] shadow-sm"
      >
        {pickerOpen ? "×" : "+"}
      </button>}

      {reactionError && (
        <span
          role="status"
          className="absolute bottom-full right-0 z-40 mb-2 max-w-56 rounded-lg bg-red-50 px-2 py-1 text-[10px] text-red-700 shadow"
        >
          {reactionError}
        </span>
      )}

      {pickerOpen && (
        <div className="absolute bottom-full right-0 z-40 mb-2 grid w-max max-w-[90vw] grid-cols-6 gap-0.5 rounded-full border border-[#eadcc8] bg-white/95 px-1.5 py-1 shadow-lg">
          {reactionDetails.map((reaction) => (
            <button
              key={reaction.code}
              type="button"
              disabled={!!busyCode}
              onClick={() => void toggleReaction(reaction.code)}
              title={reaction.label}
              aria-label={reaction.label}
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition ${
                reaction.mine
                  ? "bg-[#fff0d0] ring-1 ring-[#b99558]"
                  : "hover:bg-[#f7f1e8]"
              } disabled:opacity-50`}
            >
              <img
                src={reaction.sticker_path || ""}
                alt={reaction.label}
                className="h-7 w-7 object-contain"
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
