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

type ProfileRow = {
  id: string;
  full_name: string | null;
  username: string | null;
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
  const [profiles, setProfiles] = useState<ProfileRow[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [busyCode, setBusyCode] = useState("");
  const [reactionError, setReactionError] = useState("");

  const loadReactions = useCallback(async () => {
    const [{ data: typeData }, { data: reactionData }] = await Promise.all([
      supabase
        .from("py_community_reaction_types")
        .select("code,label,sticker_path,sort_order")
        .eq("is_active", true)
        .order("sort_order", { ascending: true }),
      supabase
        .from(table)
        .select("id,user_id,reaction_code")
        .eq(foreignKey, targetId),
    ]);

    const activeTypes = (typeData || []) as ReactionType[];
    const rows = (reactionData || []) as ReactionRow[];
    setTypes(activeTypes);
    setReactions(rows);

    const userIds = Array.from(new Set(rows.map((row) => row.user_id)));
    if (userIds.length) {
      const { data: profileData } = await supabase
        .from("profiles")
        .select("id,full_name,username")
        .in("id", userIds);
      setProfiles((profileData || []) as ProfileRow[]);
    } else {
      setProfiles([]);
    }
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
        () => {
          void loadReactions();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [foreignKey, loadReactions, table, targetId, targetType]);

  const reactionDetails = useMemo(() => {
    return types.map((type) => {
      const matching = reactions.filter(
        (reaction) => reaction.reaction_code === type.code
      );
      const names = matching.map((reaction) => {
        const profile = profiles.find((item) => item.id === reaction.user_id);
        return (
          profile?.full_name ||
          (profile?.username ? `@${profile.username}` : "အသုံးပြုသူ")
        );
      });
      return {
        ...type,
        count: matching.length,
        names,
        mine: matching.some((reaction) => reaction.user_id === userId),
      };
    });
  }, [profiles, reactions, types, userId]);

  async function toggleReaction(code: string) {
    if (!userId || busyCode) return;
    setBusyCode(code);

    const existing = reactions.find(
      (reaction) =>
        reaction.user_id === userId && reaction.reaction_code === code
    );

    setReactionError("");
    try {
      if (existing) {
        const { error } = await supabase
          .from(table)
          .delete()
          .eq(foreignKey, targetId)
          .eq("user_id", userId);
        if (error) throw error;
      } else {
        // Database constraint permits one reaction per user and target.
        // Upsert replaces the user's previous owl reaction instead of
        // attempting a second row that would violate the unique constraint.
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
    } catch (error) {
      setReactionError(
        error instanceof Error ? error.message : "Reaction ပြောင်းလဲမရပါ။"
      );
    } finally {
      setBusyCode("");
    }
  }

  if (!types.length) return null;

  return (
    <div className="relative flex shrink-0 items-center self-center">
      <div className="inline-flex max-w-[104px] flex-wrap items-center justify-center gap-0.5 rounded-2xl border border-[#eadcc8] bg-[#fffaf5]/95 px-1 py-1 shadow-sm">
        {reactionDetails.filter((reaction) => reaction.count > 0 && !!reaction.sticker_path).map((reaction) => {
          return (
            <button
              key={reaction.code}
              type="button"
              disabled={!!busyCode}
              onClick={() => void toggleReaction(reaction.code)}
              title={`${reaction.label}${reaction.names.length ? ` · ${reaction.names.join(", ")}` : ""}`}
              aria-label={`${reaction.label} ${reaction.count}`}
              className={`relative flex h-7 min-w-7 items-center justify-center rounded-full px-0.5 transition ${
                reaction.mine
                  ? "bg-[#f3dfb5] ring-1 ring-[#b99558]"
                  : "hover:bg-[#f7f1e8]"
              } disabled:opacity-60`}
            >
              <img
                src={reaction.sticker_path || ""}
                alt={reaction.label}
                className="h-5 w-5 object-contain"
              />
              {reaction.count > 0 && (
                <span className="ml-0.5 text-[10px] font-bold tabular-nums text-[#791e30]">
                  {reaction.count}
                </span>
              )}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setPickerOpen((open) => !open)}
          aria-expanded={pickerOpen}
          aria-label="Reaction အားလုံးကြည့်ရန်"
          className="flex h-6 w-6 items-center justify-center rounded-full bg-[#791e30] text-base font-bold leading-none text-[#e2c17d]"
        >
          {pickerOpen ? "×" : "+"}
        </button>
      </div>

      {reactionError && (
        <span role="status" className="absolute bottom-full right-0 z-30 mb-2 max-w-56 rounded-lg bg-red-50 px-2 py-1 text-[10px] text-red-700 shadow">
          {reactionError}
        </span>
      )}

      {pickerOpen && (
        <div className="absolute bottom-full right-0 z-30 mb-2 w-56 rounded-2xl border border-[#eadcc8] bg-white p-3 shadow-lg">
          <div className="grid grid-cols-3 gap-2">
            {reactionDetails.map((reaction) => (
              <button
                key={reaction.code}
                type="button"
                disabled={!!busyCode}
                onClick={() => void toggleReaction(reaction.code)}
                className={`flex min-w-0 flex-col items-center gap-1 rounded-xl border p-2 ${
                  reaction.mine
                    ? "border-[#b99558] bg-[#fff5df]"
                    : "border-[#f0e7dc] bg-[#fffaf5]"
                } disabled:opacity-60`}
              >
                {reaction.sticker_path ? (
                  <img
                    src={reaction.sticker_path || ""}
                    alt={reaction.label}
                    className="h-10 w-10 object-contain"
                  />
                ) : (
                  <span className="h-10" />
                )}
                <span className="text-xs font-bold text-[#791e30]">
                  {reaction.label}
                </span>
                <span className="break-words text-center text-[10px] text-[#927f70]">
                  {reaction.count} · {reaction.names.join(", ") || "မရှိသေးပါ"}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
