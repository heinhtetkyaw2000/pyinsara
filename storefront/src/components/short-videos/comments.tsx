"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type Comment = {
  id: string;
  video_id: string;
  user_id: string;
  content: string;
  created_at: string;
};

export default function ShortVideoComments({
  videoId,
  userId,
}: {
  videoId: string;
  userId: string;
}) {
  const [comments, setComments] = useState<Comment[]>([]);
  const [content, setContent] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  const loadComments = useCallback(async () => {
    const { data, error } = await supabase
      .from("short_video_comments")
      .select("id,video_id,user_id,content,created_at")
      .eq("video_id", videoId)
      .order("created_at", { ascending: true });

    if (!error) setComments(data || []);
    setLoading(false);
  }, [videoId]);

  useEffect(() => {
    loadComments();

    const channel = supabase
      .channel(`short-video-comments-${videoId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "short_video_comments",
          filter: `video_id=eq.${videoId}`,
        },
        () => loadComments()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [videoId, loadComments]);

  async function sendComment() {
    const text = content.trim();

    if (!userId) {
      alert("Comment ရေးရန် Login ဝင်ပါ။");
      return;
    }

    if (!text || sending) return;

    setSending(true);

    const { error } = await supabase
      .from("short_video_comments")
      .insert({
        video_id: videoId,
        user_id: userId,
        content: text,
      });

    if (error) {
      alert(error.message);
    } else {
      setContent("");
      await loadComments();
    }

    setSending(false);
  }

  async function deleteComment(commentId: string) {
    if (!confirm("ဒီ Comment ကို ဖျက်မှာ သေချာပါသလား။")) return;

    const { error } = await supabase
      .from("short_video_comments")
      .delete()
      .eq("id", commentId)
      .eq("user_id", userId);

    if (error) alert(error.message);
    else await loadComments();
  }

  return (
    <section className="rounded-2xl border border-white/10 bg-white/5 p-4">
      <h3 className="mb-3 font-bold">
        Comments ({comments.length})
      </h3>

      <div className="max-h-72 space-y-3 overflow-y-auto">
        {loading && (
          <p className="text-sm text-white/50">Loading...</p>
        )}

        {!loading && comments.length === 0 && (
          <p className="text-sm text-white/50">
            Comment မရှိသေးပါ။
          </p>
        )}

        {comments.map((comment) => (
          <div
            key={comment.id}
            className="flex items-start justify-between gap-3 border-b border-white/10 pb-3"
          >
            <div className="min-w-0">
              <p className="text-xs text-amber-300">
                {comment.user_id === userId
                  ? "You"
                  : `User ${comment.user_id.slice(0, 8)}`}
              </p>

              <p className="mt-1 whitespace-pre-wrap break-words text-sm">
                {comment.content}
              </p>

              <p className="mt-1 text-[10px] text-white/40">
                {new Date(comment.created_at).toLocaleString()}
              </p>
            </div>

            {comment.user_id === userId && (
              <button
                onClick={() => deleteComment(comment.id)}
                className="text-xs text-red-300"
              >
                ဖျက်
              </button>
            )}
          </div>
        ))}
      </div>

      <div className="mt-4 flex gap-2">
        <input
          value={content}
          onChange={(event) => setContent(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              sendComment();
            }
          }}
          maxLength={2000}
          placeholder="Comment ရေးပါ..."
          className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/30 px-3 py-3 text-sm outline-none focus:border-amber-400"
        />

        <button
          onClick={sendComment}
          disabled={sending || !content.trim()}
          className="rounded-xl bg-[#861D2B] px-4 text-sm font-bold disabled:opacity-40"
        >
          {sending ? "..." : "ပို့"}
        </button>
      </div>
    </section>
  );
}
