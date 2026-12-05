"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import { supabase } from "@/lib/supabase";

type ReactionType = "love" | "haha" | "sad" | "wow" | "angry" | "thanks";

const OWLS: { type: ReactionType; label: string; image: string }[] = [
  { type: "love", label: "Love", image: "/owls/love.webp" },
  { type: "haha", label: "Funny", image: "/owls/funny.webp" },
  { type: "sad", label: "Sad", image: "/owls/sad.webp" },
  { type: "wow", label: "Wow", image: "/owls/wow.webp" },
  { type: "angry", label: "Angry", image: "/owls/angry.webp" },
  { type: "thanks", label: "Thanks", image: "/owls/thanks.webp" },
];

type ReactionRow = {
  user_id: string;
  reaction_type: ReactionType;
};

export default function PostReactions({ postId }: { postId: string }) {
  const [userId, setUserId] = useState("");
  const [rows, setRows] = useState<ReactionRow[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data: auth } = await supabase.auth.getUser();
    const uid = auth.user?.id || "";
    setUserId(uid);

    const { data, error } = await supabase
      .from("channel_post_reactions")
      .select("user_id,reaction_type")
      .eq("post_id", postId);

    if (!error && data) setRows(data as ReactionRow[]);
  }, [postId]);

  useEffect(() => {
    load();

    const channel = supabase
      .channel(`channel-post-reactions-${postId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "channel_post_reactions",
          filter: `post_id=eq.${postId}`,
        },
        load
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [load, postId]);

  const toggle = async (type: ReactionType) => {
    if (!userId || busy) return;
    setBusy(true);

    const current = rows.find((r) => r.user_id === userId);

    if (current?.reaction_type === type) {
      const { error } = await supabase
        .from("channel_post_reactions")
        .delete()
        .eq("post_id", postId)
        .eq("user_id", userId);

      if (error) alert(error.message);
    } else {
      const { error } = await supabase
        .from("channel_post_reactions")
        .upsert(
          { post_id: postId, user_id: userId, reaction_type: type },
          { onConflict: "post_id,user_id" }
        );

      if (error) alert(error.message);
    }

    await load();
    setBusy(false);
  };

  return (
    <div className="flex flex-wrap items-center gap-2 py-2">
      {OWLS.map((owl) => {
        const count = rows.filter((r) => r.reaction_type === owl.type).length;
        const selected = rows.some(
          (r) => r.user_id === userId && r.reaction_type === owl.type
        );

        return (
          <button
            key={owl.type}
            type="button"
            disabled={!userId || busy}
            onClick={() => toggle(owl.type)}
            title={owl.label}
            aria-label={`${owl.label} ${count}`}
            className={`flex items-center gap-1 rounded-full border px-2 py-1 text-sm ${
              selected
                ? "border-amber-500 bg-amber-50"
                : "border-gray-200 bg-white"
            }`}
          >
            <Image src={owl.image} alt={owl.label} width={25} height={25} />
            <span>{count}</span>
          </button>
        );
      })}
    </div>
  );
}
