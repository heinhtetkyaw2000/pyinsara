"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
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
  /** "mine": bar sits left of own bubble; "other": right of theirs. */
  align?: "mine" | "other" | "channel";
  /** "overlay": always-open reaction pill for the long-press menu. */
  variant?: "inline" | "overlay";
  /** Called after a reaction is added/changed/removed successfully. */
  onReacted?: () => void;
};

const PICKER_WIDTH = 248;

export default function OwlReactionBar({
  targetId,
  targetType,
  userId,
  align = "channel",
  variant = "inline",
  onReacted,
}: Props) {
  const table =
    targetType === "message"
      ? "py_community_message_reactions"
      : "py_community_channel_reactions";
  const foreignKey = targetType === "message" ? "message_id" : "post_id";

  const [types, setTypes] = useState<ReactionType[]>([]);
  const [reactions, setReactions] = useState<ReactionRow[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerPos, setPickerPos] = useState<{ left: number; bottom: number } | null>(null);
  const [busyCode, setBusyCode] = useState("");
  const [reactionError, setReactionError] = useState("");
  const addButtonRef = useRef<HTMLButtonElement>(null);
  // Unique per instance: the inline bar and the long-press overlay bar for
  // the same message mount at the same time. Supabase returns the existing
  // channel for a duplicate topic, and adding callbacks after subscribe()
  // throws — which crashed the whole page on long-press.
  const instanceId = useId().replace(/[^a-zA-Z0-9]/g, "");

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

    let channel: ReturnType<typeof supabase.channel> | null = null;
    try {
      channel = supabase
        .channel(`owl-reactions-${targetType}-${targetId}-${instanceId}`)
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
    } catch {
      // Realtime is best-effort; never crash the page over it.
      channel = null;
    }

    return () => {
      if (channel) void supabase.removeChannel(channel);
    };
  }, [foreignKey, instanceId, loadReactions, table, targetId, targetType]);

  // Close picker on scroll/resize/Escape so the fixed-position pill
  // never detaches from its message.
  useEffect(() => {
    if (!pickerOpen) return;
    const close = () => setPickerOpen(false);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [pickerOpen]);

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

  function togglePicker() {
    if (pickerOpen) {
      setPickerOpen(false);
      return;
    }
    const rect = addButtonRef.current?.getBoundingClientRect();
    if (rect) {
      // Center the pill on the + button, clamped inside the viewport.
      const left = Math.min(
        Math.max(8, rect.left + rect.width / 2 - PICKER_WIDTH / 2),
        Math.max(8, window.innerWidth - PICKER_WIDTH - 8)
      );
      setPickerPos({ left, bottom: window.innerHeight - rect.top + 6 });
    }
    setPickerOpen(true);
  }

  async function toggleReaction(code: string) {
    if (!userId || busyCode) return;

    setBusyCode(code);
    setReactionError("");

    const existing = reactions.find((item) => item.user_id === userId);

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
      onReacted?.();
    } catch (error) {
      setReactionError(
        error instanceof Error ? error.message : "တုံ့ပြန်မှု ပြောင်းလဲမရပါ။"
      );
    } finally {
      setBusyCode("");
    }
  }

  if (!types.length) return null;

  if (variant === "overlay") {
    return (
      <div
        onPointerDown={(event) => event.stopPropagation()}
        onContextMenu={(event) => event.stopPropagation()}
        className="relative shrink-0"
      >
        <div
          role="menu"
          aria-label="ဇီးကွက် တုံ့ပြန်မှု များ"
          className="py-reaction-pop flex w-[min(288px,calc(100vw-32px))] items-center justify-between rounded-full bg-[#2b2126]/95 px-3 py-2 shadow-[0_10px_32px_rgba(0,0,0,0.45)] ring-1 ring-white/10 backdrop-blur"
        >
          {reactionDetails.map((reaction, index) => (
            <button
              key={reaction.code}
              type="button"
              role="menuitem"
              disabled={!!busyCode}
              onClick={() => void toggleReaction(reaction.code)}
              title={reaction.label}
              aria-label={reaction.label}
              aria-pressed={reaction.mine}
              style={{ animationDelay: `${index * 25}ms` }}
              className={`py-reaction-pop flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition duration-150 hover:-translate-y-0.5 hover:scale-125 active:scale-95 ${
                reaction.mine
                  ? "bg-[#fff0d0] ring-2 ring-[#b99558]"
                  : "hover:bg-white/10"
              } disabled:opacity-50`}
            >
              <img
                src={reaction.sticker_path || ""}
                alt=""
                className="h-8 w-8 object-contain"
              />
            </button>
          ))}
        </div>
        {reactionError && (
          <span
            role="status"
            className="absolute left-0 top-full z-40 mt-2 max-w-64 rounded-lg bg-red-50 px-2 py-1 text-[11px] text-red-700 shadow"
          >
            {reactionError}
          </span>
        )}
      </div>
    );
  }

  const visibleReactions = reactionDetails.filter(
    (reaction) => reaction.count > 0
  );
  const hasMine = reactions.some((reaction) => reaction.user_id === userId);

  return (
    <div
      onPointerDown={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.stopPropagation()}
      className={`relative z-10 flex shrink-0 flex-wrap items-center gap-1 ${
        align === "mine"
          ? "-mr-2.5 self-end pb-0.5"
          : align === "other"
            ? "-ml-2.5 self-end pb-0.5"
            : "max-w-[42vw] justify-end"
      }`}
    >
      {visibleReactions.map((reaction) => (
        <button
          key={reaction.code}
          type="button"
          disabled={!!busyCode}
          onClick={() => void toggleReaction(reaction.code)}
          title={reaction.label}
          aria-label={`${reaction.label} ${reaction.count} ခု${reaction.mine ? "၊ သင် ရွေးထားသည်၊ နှိပ်လျှင် ဖြုတ်မည်" : ""}`}
          aria-pressed={reaction.mine}
          className={`py-reaction-chip inline-flex h-5 items-center gap-0.5 rounded-full px-1.5 shadow-md ring-1 transition active:scale-90 ${
            reaction.mine
              ? "bg-[#fff0d0] ring-[#b99558]"
              : "bg-white ring-black/5"
          } disabled:opacity-60`}
        >
          <img
            src={reaction.sticker_path || ""}
            alt=""
            className="h-[14px] w-[14px] object-contain"
          />
          <span className="text-[10px] font-bold leading-none tabular-nums text-[#791e30]">
            {reaction.count}
          </span>
        </button>
      ))}

      <button
        ref={addButtonRef}
        type="button"
        onClick={togglePicker}
        aria-expanded={pickerOpen}
        aria-label={hasMine ? "တုံ့ပြန်မှု ပြောင်းရန်" : "တုံ့ပြန်မှု ရွေးရန်"}
        title={hasMine ? "တုံ့ပြန်မှု ပြောင်းရန်" : "တုံ့ပြန်မှု ရွေးရန်"}
        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold leading-none shadow-sm ring-1 transition active:scale-90 ${
          pickerOpen
            ? "bg-[#791e30] text-[#e2c17d] ring-[#791e30]"
            : "bg-white/90 text-[#791e30] opacity-60 ring-black/5 hover:opacity-100"
        }`}
      >
        {pickerOpen ? "×" : "+"}
      </button>

      {reactionError && (
        <span
          role="status"
          className="absolute bottom-full right-0 z-40 mb-2 max-w-56 rounded-lg bg-red-50 px-2 py-1 text-[10px] text-red-700 shadow"
        >
          {reactionError}
        </span>
      )}

      {pickerOpen && pickerPos && (
        <>
          {/* Tap anywhere outside to close — no floating × needed. */}
          <button
            type="button"
            aria-label="တုံ့ပြန်မှု ရွေးချယ်မှု ပိတ်ရန်"
            onClick={() => setPickerOpen(false)}
            className="fixed inset-0 z-30 cursor-default bg-transparent"
          />
          <div
            role="menu"
            aria-label="ဇီးကွက် တုံ့ပြန်မှု များ"
            style={{ left: pickerPos.left, bottom: pickerPos.bottom, width: PICKER_WIDTH }}
            className="py-reaction-pop fixed z-40 flex items-center justify-between rounded-full bg-white/95 px-2 py-1.5 shadow-[0_8px_28px_rgba(84,21,34,0.28)] ring-1 ring-[#eadcc8] backdrop-blur"
          >
            {reactionDetails.map((reaction, index) => (
              <button
                key={reaction.code}
                type="button"
                role="menuitem"
                disabled={!!busyCode}
                onClick={() => void toggleReaction(reaction.code)}
                title={reaction.label}
                aria-label={reaction.label}
                aria-pressed={reaction.mine}
                style={{ animationDelay: `${index * 25}ms` }}
                className={`py-reaction-pop flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition duration-150 hover:-translate-y-0.5 hover:scale-125 active:scale-95 ${
                  reaction.mine
                    ? "bg-[#fff0d0] ring-2 ring-[#b99558]"
                    : "hover:bg-[#f7f1e8]"
                } disabled:opacity-50`}
              >
                <img
                  src={reaction.sticker_path || ""}
                  alt=""
                  className="h-[30px] w-[30px] object-contain"
                />
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
