"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { OWL_REACTIONS, ReactionType } from "./types";

type Props = {
  videoId: string;
  userId: string;
  initialCounts?: Partial<Record<ReactionType, number>>;
  initialReaction?: ReactionType | null;
};

export default function ReactionBar({
  videoId,
  userId,
  initialCounts = {},
  initialReaction = null,
}: Props) {
  const [counts, setCounts] = useState(initialCounts);
  const [selected, setSelected] = useState<ReactionType | null>(
    initialReaction
  );
  const [busy, setBusy] = useState(false);

  async function react(type: ReactionType) {
    if (!userId) {
      alert("Reaction ပေးရန် Login ဝင်ပါ။");
      return;
    }

    if (busy) return;
    setBusy(true);

    const previous = selected;

    setSelected(previous === type ? null : type);
    setCounts((old) => {
      const next = { ...old };

      if (previous) {
        next[previous] = Math.max(0, (next[previous] || 0) - 1);
      }

      if (previous !== type) {
        next[type] = (next[type] || 0) + 1;
      }

      return next;
    });

    try {
      if (previous === type) {
        const { error } = await supabase
          .from("short_video_reactions")
          .delete()
          .eq("video_id", videoId)
          .eq("user_id", userId);

        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("short_video_reactions")
          .upsert(
            {
              video_id: videoId,
              user_id: userId,
              reaction_type: type,
            },
            { onConflict: "video_id,user_id" }
          );

        if (error) throw error;
      }
    } catch (error) {
      setSelected(previous);
      setCounts(initialCounts);

      alert(
        error instanceof Error
          ? error.message
          : "Reaction ပေးလို့မရပါ။"
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {OWL_REACTIONS.map((reaction) => {
        const active = selected === reaction.type;

        return (
          <button
            key={reaction.type}
            type="button"
            disabled={busy}
            onClick={() => react(reaction.type)}
            title={reaction.label}
            className={`flex min-w-12 flex-col items-center rounded-xl p-2 transition ${
              active
                ? "bg-amber-500/20 ring-1 ring-amber-400"
                : "bg-white/5"
            } disabled:opacity-50`}
          >
            <img
              src={reaction.image}
              alt={reaction.label}
              className="h-9 w-9 object-contain"
            />
            <span className="mt-1 text-[10px]">
              {reaction.label}
            </span>
            <span className="text-xs text-white/70">
              {counts[reaction.type] || 0}
            </span>
          </button>
        );
      })}
    </div>
  );
}
