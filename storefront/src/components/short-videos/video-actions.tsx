"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";

type Props = {
  videoId: string;
  creatorId: string;
  userId: string;
  initialFollowing?: boolean;
  allowDownload?: boolean;
  onDeleted?: () => void;
};

export default function ShortVideoActions({
  videoId,
  creatorId,
  userId,
  initialFollowing = false,
  allowDownload = true,
  onDeleted,
}: Props) {
  const [following, setFollowing] = useState(initialFollowing);
  const [busy, setBusy] = useState(false);

  async function toggleFollow() {
    if (!userId) {
      alert("Follow လုပ်ရန် Login ဝင်ပါ။");
      return;
    }

    if (creatorId === userId) return;
    if (busy) return;

    setBusy(true);
    const previous = following;
    setFollowing(!previous);

    const result = previous
      ? await supabase
          .from("short_video_follows")
          .delete()
          .eq("follower_id", userId)
          .eq("creator_id", creatorId)
      : await supabase
          .from("short_video_follows")
          .insert({
            follower_id: userId,
            creator_id: creatorId,
          });

    if (result.error) {
      setFollowing(previous);
      alert(result.error.message);
    }

    setBusy(false);
  }

  async function shareVideo() {
    const url = `${window.location.origin}/short-videos#${videoId}`;

    try {
      if (navigator.share) {
        await navigator.share({
          title: "Pyinsara Short Video",
          url,
        });
      } else {
        await navigator.clipboard.writeText(url);
        alert("Video Link ကို Copy လုပ်ပြီးပါပြီ။");
      }
    } catch {
      // User cancelled sharing.
    }
  }

  async function downloadVideo() {
    if (!allowDownload && userId !== creatorId) {
      alert("ဒီ Video ကို Download ခွင့်မပြုထားပါ။");
      return;
    }

    if (!userId) {
      alert("Download လုပ်ရန် Login ဝင်ပါ။");
      return;
    }

    try {
      const { data: video, error } = await supabase
        .from("short_videos")
        .select("video_path,privacy,allow_download")
        .eq("id", videoId)
        .single();

      if (error) throw error;
      if (!video?.video_path) throw new Error("Video မတွေ့ပါ။");

      if (video.privacy === "private" && userId !== creatorId) {
        throw new Error("ဒီ Video ကို ကြည့်ခွင့်မရှိပါ။");
      }

      if (!video.allow_download && userId !== creatorId) {
        throw new Error("ဒီ Video ကို Download ခွင့်မပြုထားပါ။");
      }

      const { data, error: urlError } = await supabase.storage
        .from("short-videos")
        .createSignedUrl(video.video_path, 300);

      if (urlError || !data?.signedUrl) {
        throw urlError || new Error("Download URL မရပါ။");
      }

      const response = await fetch(data.signedUrl);
      if (!response.ok) throw new Error("Download မအောင်မြင်ပါ။");

      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = video.video_path.split("/").pop() || "pyinsara-video";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (error) {
      alert(error instanceof Error ? error.message : "Download မရပါ။");
    }
  }

  async function reportVideo() {
    if (!userId) {
      alert("Report လုပ်ရန် Login ဝင်ပါ။");
      return;
    }

    const reason = window.prompt(
      "Report အကြောင်းရင်း ရွေးပါ။ Spam / Harassment / Inappropriate / Other"
    );

    if (!reason?.trim()) return;

    const { error } = await supabase
      .from("short_video_reports")
      .insert({
        video_id: videoId,
        reporter_id: userId,
        reason: reason.trim(),
      });

    if (error) {
      alert(error.message);
    } else {
      alert("Report ပို့ပြီးပါပြီ။");
    }
  }

  async function deleteVideo() {
    if (!userId || userId !== creatorId) return;

    if (!confirm("ဒီ Video ကို ဖျက်မှာ သေချာပါသလား။")) return;

    setBusy(true);

    const { data, error } = await supabase
      .from("short_videos")
      .select("video_path")
      .eq("id", videoId)
      .eq("user_id", userId)
      .single();

    if (error || !data) {
      alert(error?.message || "Video မတွေ့ပါ။");
      setBusy(false);
      return;
    }

    const { error: deleteError } = await supabase
      .from("short_videos")
      .delete()
      .eq("id", videoId)
      .eq("user_id", userId);

    if (deleteError) {
      alert(deleteError.message);
      setBusy(false);
      return;
    }

    await supabase.storage
      .from("short-videos")
      .remove([data.video_path]);

    onDeleted?.();
    setBusy(false);
  }

  return (
    <div className="flex flex-wrap gap-2">
      {creatorId !== userId && (
        <button
          onClick={toggleFollow}
          disabled={busy}
          className="rounded-full bg-[#861D2B] px-4 py-2 text-xs font-bold disabled:opacity-50"
        >
          {following ? "Following ✓" : "+ Follow"}
        </button>
      )}

      {(allowDownload || userId === creatorId) && (
        <button
          onClick={downloadVideo}
          className="rounded-full bg-white/10 px-4 py-2 text-xs"
        >
          ⬇ Download
        </button>
      )}

      <button
        onClick={shareVideo}
        className="rounded-full bg-white/10 px-4 py-2 text-xs"
      >
        ↗ Share
      </button>

      <button
        onClick={reportVideo}
        className="rounded-full bg-white/10 px-4 py-2 text-xs"
      >
        ⚑ Report
      </button>

      {userId === creatorId && (
        <button
          onClick={deleteVideo}
          disabled={busy}
          className="rounded-full bg-red-950 px-4 py-2 text-xs text-red-200 disabled:opacity-50"
        >
          Delete Video
        </button>
      )}
    </div>
  );
}
