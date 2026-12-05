"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import type { ReactionType, ShortVideo } from "@/components/short-videos/types";
import ReactionBar from "@/components/short-videos/reaction-bar";
import ShortVideoComments from "@/components/short-videos/comments";
import ShortVideoActions from "@/components/short-videos/video-actions";

type FeedVideo = ShortVideo & {
  creator_name: string;
  view_count: number;
  following: boolean;
  reaction_counts: Record<string, number>;
  my_reaction: ReactionType | null;
  video_url: string;
  thumbnail_url: string | null;
};

export default function ShortVideosPage() {
  const [videos, setVideos] = useState<FeedVideo[]>([]);
  const [userId, setUserId] = useState("");
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  const loadFeed = useCallback(async () => {
    const { data: auth } = await supabase.auth.getUser();
    const currentUserId = auth.user?.id || "";
    setUserId(currentUserId);

    const { data, error } = await supabase
      .from("short_videos")
      .select("id,user_id,caption,video_path,thumbnail_path,status,created_at,privacy,allow_comments,allow_download,duration_seconds,music_path,video_settings")
      .eq("status", "published")
      .or(`privacy.eq.public,user_id.eq.${currentUserId || "00000000-0000-0000-0000-000000000000"}`)
      .order("created_at", { ascending: false });

    if (error) {
      console.error(error);
      setLoading(false);
      return;
    }

    const rows = data || [];
    const creatorIds = [...new Set(rows.map((v) => v.user_id))];
    const videoIds = rows.map((v) => v.id);

    const [profiles, views, follows, reactions] = await Promise.all([
      creatorIds.length
        ? supabase.from("profiles").select("id,full_name").in("id", creatorIds)
        : Promise.resolve({ data: [] as { id: string; full_name: string | null }[] }),
      videoIds.length
        ? supabase.from("short_video_views").select("video_id").in("video_id", videoIds)
        : Promise.resolve({ data: [] as { video_id: string }[] }),
      currentUserId
        ? supabase.from("short_video_follows").select("creator_id").eq("follower_id", currentUserId)
        : Promise.resolve({ data: [] as { creator_id: string }[] }),
      videoIds.length
        ? supabase.from("short_video_reactions").select("video_id,user_id,reaction_type").in("video_id", videoIds)
        : Promise.resolve({ data: [] as { video_id: string; user_id: string; reaction_type: string }[] }),
    ]);

    const profileMap = new Map(
      (profiles.data || []).map((p) => [p.id, p.full_name || "Pyinsara User"])
    );
    const viewCounts = new Map<string, number>();
    (views.data || []).forEach((v) =>
      viewCounts.set(v.video_id, (viewCounts.get(v.video_id) || 0) + 1)
    );

    const followingIds = new Set(
      (follows.data || []).map((f) => f.creator_id)
    );

    const reactionCounts = new Map<string, Record<string, number>>();
    const myReactions = new Map<string, ReactionType>();

    (reactions.data || []).forEach((r) => {
      const counts = reactionCounts.get(r.video_id) || {};
      counts[r.reaction_type] = (counts[r.reaction_type] || 0) + 1;
      reactionCounts.set(r.video_id, counts);
      if (r.user_id === currentUserId) {
        myReactions.set(r.video_id, r.reaction_type as ReactionType);
      }
    });

    const signedRows = await Promise.all(
      rows.map(async (v) => {
        const [{ data: videoData, error: videoError }, coverResult] =
          await Promise.all([
            supabase.storage
              .from("short-videos")
              .createSignedUrl(v.video_path, 3600),
            v.thumbnail_path
              ? supabase.storage
                  .from("short-videos")
                  .createSignedUrl(v.thumbnail_path, 3600)
              : Promise.resolve({ data: null, error: null }),
          ]);

        if (videoError || !videoData?.signedUrl) {
          console.error("Video URL error:", videoError);
          return null;
        }

        return {
          ...v,
          video_url: videoData.signedUrl,
          thumbnail_url: coverResult.data?.signedUrl || null,
        };
      })
    );

    setVideos(
      signedRows.filter((v): v is NonNullable<typeof v> => v !== null).map((v) => ({
        ...v,
        creator_name: profileMap.get(v.user_id) || "Pyinsara User",
        view_count: viewCounts.get(v.id) || 0,
        following: followingIds.has(v.user_id),
        reaction_counts: reactionCounts.get(v.id) || {},
        my_reaction: myReactions.get(v.id) || null,
      }))
    );
    setLoading(false);
  }, []);

  useEffect(() => {
    loadFeed();

    const channel = supabase
      .channel("short-video-feed")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "short_videos" },
        () => loadFeed()
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "short_video_reactions" },
        () => loadFeed()
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "short_video_comments" },
        () => loadFeed()
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "short_video_follows" },
        () => loadFeed()
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [loadFeed]);

  async function recordView(videoId: string, creatorId: string) {
    if (!userId || userId === creatorId) return;

    await supabase.from("short_video_views").upsert(
      { video_id: videoId, viewer_id: userId },
      { onConflict: "video_id,viewer_id", ignoreDuplicates: true }
    );
  }

  const filteredVideos = videos.filter((video) =>
    `${video.caption || ""} ${video.creator_name}`
      .toLowerCase()
      .includes(search.toLowerCase())
  );

  return (
    <main className="min-h-screen bg-[#171316] pb-24 text-white">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#171316]/95 p-4 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-black text-[#D8B56D]">
              Pyinsara Short Videos
            </h1>
            <p className="text-xs text-white/50">Discover • Watch • Share</p>
          </div>
          <Link
            href="/short-videos/upload"
            className="rounded-full bg-[#861D2B] px-4 py-2 text-sm font-bold"
          >
            ＋ Upload
          </Link>
        </div>
        <div className="mx-auto mt-3 max-w-3xl">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Video နဲ့ Creator ရှာရန်..."
            className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm outline-none focus:border-[#B99558]"
          />
        </div>
      </header>

      <section className="mx-auto max-w-3xl space-y-6 p-3">
        {loading ? (
          <p className="py-16 text-center text-white/50">Loading videos...</p>
        ) : filteredVideos.length === 0 ? (
          <div className="py-20 text-center">
            <p className="text-lg font-bold">Video မရှိသေးပါ။</p>
            <p className="mt-2 text-sm text-white/50">
              ပထမဆုံး Short Video ကို Upload လုပ်လိုက်ပါ။
            </p>
          </div>
        ) : (
          filteredVideos.map((video) => (
            <article
              key={video.id}
              id={video.id}
              className="overflow-hidden rounded-2xl border border-white/10 bg-[#241E22]"
            >
              <div className="flex items-center justify-between gap-3 p-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold">
                    {video.creator_name}
                  </p>
                  <p className="text-xs text-white/40">
                    {new Date(video.created_at).toLocaleString()}
                  </p>
                </div>
                <span className="text-xs text-white/50">
                  ▶ {video.view_count} views
                </span>
              </div>

              <div className="relative flex min-h-0 items-center justify-center overflow-hidden bg-black">
                <video
                  src={video.video_url}
                  poster={video.thumbnail_url || undefined}
                  controls
                  playsInline
                  loop
                  preload="metadata"
                  onPlay={(e) => {
                    e.currentTarget.playbackRate =
                      video.video_settings?.speed || 1;
                    recordView(video.id, video.user_id);
                  }}
                  onLoadedMetadata={(e) => {
                    e.currentTarget.playbackRate =
                      video.video_settings?.speed || 1;
                  }}
                  style={{
                    filter: video.video_settings?.filter || "none",
                    transform: `rotate(${video.video_settings?.rotation || 0}deg)`,
                  }}
                  className="block max-h-[75vh] w-full object-contain"
                />
                {video.video_settings?.overlay_text && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-4">
                    <p className="whitespace-pre-wrap break-words text-center text-2xl font-black text-white drop-shadow-[0_2px_5px_rgba(0,0,0,0.9)]">
                      {video.video_settings.overlay_text}
                    </p>
                  </div>
                )}
              </div>

              {video.caption && (
                <p className="whitespace-pre-wrap px-3 pt-3 text-sm">
                  {video.caption}
                </p>
              )}

              <div className="space-y-3 p-3">
                <ReactionBar
                  videoId={video.id}
                  userId={userId}
                  initialCounts={video.reaction_counts}
                  initialReaction={video.my_reaction}
                />

                <ShortVideoActions
                  videoId={video.id}
                  creatorId={video.user_id}
                  userId={userId}
                  initialFollowing={video.following}
                  allowDownload={video.allow_download}
                  onDeleted={() =>
                    setVideos((current) =>
                      current.filter((item) => item.id !== video.id)
                    )
                  }
                />

                {video.allow_comments && (
                  <ShortVideoComments
                    videoId={video.id}
                    userId={userId}
                  />
                )}
              </div>
            </article>
          ))
        )}
      </section>
    </main>
  );
}
