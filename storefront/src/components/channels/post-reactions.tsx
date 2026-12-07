"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type Reaction = "love" | "haha" | "sad" | "wow" | "angry" | "thanks";

const OWLS: { id: Reaction; image: string; label: string }[] = [
  { id: "love", image: "/owls/love.webp", label: "Love" },
  { id: "haha", image: "/owls/funny.webp", label: "Funny" },
  { id: "sad", image: "/owls/sad.webp", label: "Sad" },
  { id: "wow", image: "/owls/wow.webp", label: "Wow" },
  { id: "angry", image: "/owls/angry.webp", label: "Angry" },
  { id: "thanks", image: "/owls/thanks.webp", label: "Thanks" },
];

export default function PostReactions({ postId }: { postId: string }) {
  const [userId, setUserId] = useState("");
  const [selected, setSelected] = useState<Reaction | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);

  async function load() {
    const { data: { user } } = await supabase.auth.getUser();
    setUserId(user?.id || "");

    const { data } = await supabase
      .from("channel_post_reactions")
      .select("user_id,reaction_type")
      .eq("post_id", postId);

    const totals: Record<string, number> = {};
    let mine: Reaction | null = null;

    (data || []).forEach((item) => {
      totals[item.reaction_type] =
        (totals[item.reaction_type] || 0) + 1;

      if (item.user_id === user?.id) {
        mine = item.reaction_type as Reaction;
      }
    });

    setCounts(totals);
    setSelected(mine);
  }

  useEffect(() => {
    load();

    const sub = supabase
      .channel(`reaction-${postId}`)
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "channel_post_reactions",
        filter: `post_id=eq.${postId}`,
      }, load)
      .subscribe();

    return () => {
      supabase.removeChannel(sub);
    };
  }, [postId]);

  async function react(type: Reaction) {
    if (!userId) {
      window.location.href = "/login";
      return;
    }

    if (busy) return;
    setBusy(true);

    const result = selected === type
      ? await supabase.from("channel_post_reactions")
          .delete()
          .eq("post_id", postId)
          .eq("user_id", userId)
      : await supabase.from("channel_post_reactions")
          .upsert({
            post_id: postId,
            user_id: userId,
            reaction_type: type,
          }, { onConflict: "post_id,user_id" });

    if (!result.error) await load();
    setBusy(false);
  }

  return (
    <div className="mt-4 flex flex-wrap items-center gap-3">
      {OWLS.map((owl) => (
        <button
          key={owl.id}
          type="button"
          onClick={() => react(owl.id)}
          disabled={busy}
          title={owl.label}
          className={`flex items-center gap-1 rounded-full border px-2 py-1 ${
            selected === owl.id
              ? "border-[#E2C17D] bg-[#791E30]"
              : "border-white/10 bg-white/5"
          }`}
        >
          <img
            src={owl.image}
            alt={owl.label}
            className="h-7 w-7 object-contain"
          />
          <span className="text-xs text-white">
            {counts[owl.id] || 0}
          </span>
        </button>
      ))}
    </div>
  );
}
