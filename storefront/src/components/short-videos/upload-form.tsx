"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

const filters = [
  ["Original", "none"],
  ["Warm", "sepia(.3) saturate(1.4)"],
  ["Vintage", "sepia(.5) contrast(1.1)"],
  ["Bright", "brightness(1.2)"],
  ["Cool", "hue-rotate(15deg)"],
  ["B&W", "grayscale(1)"],
  ["Drama", "contrast(1.35)"],
  ["Soft", "brightness(1.08) contrast(.9)"],
];

export default function ShortVideoUploadForm() {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);

  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState("");
  const [caption, setCaption] = useState("");
  const [overlayText, setOverlayText] = useState("");
  const [filter, setFilter] = useState("none");
  const [speed, setSpeed] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [duration, setDuration] = useState(0);
  const [privacy, setPrivacy] = useState("public");
  const [allowComments, setAllowComments] = useState(true);
  const [allowDownload, setAllowDownload] = useState(true);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!file) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    if (!coverFile) {
      setCoverPreview("");
      return;
    }
    const url = URL.createObjectURL(coverFile);
    setCoverPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [coverFile]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = speed;
  }, [speed, preview]);

  function chooseVideo(selected: File | null) {
    setMessage("");
    if (!selected) return;

    if (!["video/mp4", "video/webm", "video/quicktime"].includes(selected.type)) {
      setMessage("MP4, WebM သို့မဟုတ် MOV Video ကိုသာ ရွေးပါ။");
      return;
    }
    if (selected.size > 200 * 1024 * 1024) {
      setMessage("Video ဖိုင်အရွယ်အစား 200MB ထက် မကျော်ရပါ။");
      return;
    }

    setFile(selected);
    setCoverFile(null);
    setDuration(0);
    setFilter("none");
    setSpeed(1);
    setRotation(0);
    setOverlayText("");
  }

  function resetEditor() {
    setFilter("none");
    setSpeed(1);
    setRotation(0);
    setOverlayText("");
    setCoverFile(null);
    if (videoRef.current) {
      videoRef.current.currentTime = 0;
      videoRef.current.playbackRate = 1;
    }
  }

  async function captureCover() {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setMessage("Video ကို ဖွင့်ပြီးမှ Cover ရွေးပါ။");
      return;
    }

    const sideways = rotation % 180 !== 0;
    const canvas = document.createElement("canvas");
    canvas.width = sideways ? video.videoHeight : video.videoWidth;
    canvas.height = sideways ? video.videoWidth : video.videoHeight;

    const context = canvas.getContext("2d");
    if (!context) {
      setMessage("Cover ပုံဖန်တီးမရပါ။");
      return;
    }

    context.translate(canvas.width / 2, canvas.height / 2);
    context.rotate((rotation * Math.PI) / 180);
    context.filter = filter;
    context.drawImage(
      video,
      -video.videoWidth / 2,
      -video.videoHeight / 2,
      video.videoWidth,
      video.videoHeight
    );

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.88)
    );
    if (!blob) {
      setMessage("Cover ပုံဖန်တီးမရပါ။");
      return;
    }

    setCoverFile(new File([blob], "cover.jpg", { type: "image/jpeg" }));
    setMessage("Cover ပုံ ရွေးပြီးပါပြီ။");
  }

  async function uploadVideo() {
    if (!file || loading) return;
    setLoading(true);
    setMessage("");
    const uploadedPaths: string[] = [];

    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      const user = auth.user;

      if (!user) {
        setMessage("Video တင်ရန် Login ဝင်ပါ။");
        router.push("/login");
        return;
      }

      const ext = file.name.split(".").pop()?.toLowerCase() || "mp4";
      const path = `${user.id}/${Date.now()}.${ext}`;

      const { error: videoError } = await supabase.storage
        .from("short-videos")
        .upload(path, file, { contentType: file.type });
      if (videoError) throw videoError;
      uploadedPaths.push(path);

      let thumbnailPath: string | null = null;
      if (coverFile) {
        thumbnailPath = `${user.id}/covers/${Date.now()}.jpg`;
        const { error: coverError } = await supabase.storage
          .from("short-videos")
          .upload(thumbnailPath, coverFile, { contentType: "image/jpeg" });
        if (coverError) throw coverError;
        uploadedPaths.push(thumbnailPath);
      }

      const { error: insertError } = await supabase
        .from("short_videos")
        .insert({
          user_id: user.id,
          caption: caption.trim(),
          video_path: path,
          thumbnail_path: thumbnailPath,
          status: "published",
          privacy,
          allow_comments: allowComments,
          allow_download: allowDownload,
          duration_seconds: duration || null,
          video_settings: {
            filter,
            speed,
            rotation,
            overlay_text: overlayText,
          },
        });

      if (insertError) throw insertError;

      router.push("/short-videos");
      router.refresh();
    } catch (error) {
      if (uploadedPaths.length) {
        await supabase.storage.from("short-videos").remove(uploadedPaths);
      }
      setMessage(error instanceof Error ? error.message : "Video တင်မရပါ။");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4 pb-28">
      <label className="flex w-full min-w-0 cursor-pointer items-center gap-3 rounded-2xl border-2 border-dashed border-[#B99558] bg-white/5 p-4">
        <span className="text-3xl">🎬</span>
        <span className="min-w-0 flex-1">
          <b className="block">Video ရွေးရန် / ပြောင်းရန်</b>
          <small className="text-white/50">MP4 · WebM · MOV · 200MB</small>
        </span>
        <input
          type="file"
          accept="video/mp4,video/webm,video/quicktime"
          className="hidden"
          onChange={(e) => chooseVideo(e.target.files?.[0] || null)}
        />
      </label>

      {preview && (
        <>
          <div className="relative overflow-hidden rounded-2xl bg-black">
            <video
              ref={videoRef}
              src={preview}
              controls
              playsInline
              onLoadedMetadata={(e) =>
                setDuration(Number.isFinite(e.currentTarget.duration)
                  ? e.currentTarget.duration
                  : 0)
              }
              className="mx-auto max-h-[55vh] w-full object-contain"
              style={{
                filter,
                transform: `rotate(${rotation}deg)`,
              }}
            />
            {overlayText && (
              <div className="pointer-events-none absolute inset-x-3 top-1/2 -translate-y-1/2 text-center">
                <span className="rounded-lg bg-black/50 px-3 py-2 text-xl font-bold text-white">
                  {overlayText}
                </span>
              </div>
            )}
          </div>

          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-xs text-white/50">
            <span className="min-w-0 flex-1 break-all">{file?.name}</span>
            <span>{Math.round(duration)} sec</span>
            <button onClick={resetEditor} type="button">↺ Reset</button>
          </div>

          <section className="rounded-2xl border border-white/10 bg-white/5 p-3">
            <h3 className="mb-3 font-bold text-[#E2C17D]">✨ Effects & Filters</h3>
            <div className="grid grid-cols-4 gap-2">
              {filters.map(([name, value]) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => setFilter(value)}
                  className={`rounded-lg border px-1 py-3 text-xs ${
                    filter === value
                      ? "border-[#E2C17D] bg-[#861D2B]"
                      : "border-white/10 bg-black/20"
                  }`}
                >
                  {name}
                </button>
              ))}
            </div>
          </section>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-white/10 bg-white/5 p-3">
              <label className="mb-2 block text-sm font-bold">⏩ Speed</label>
              <select
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
                className="w-full min-w-0 rounded-lg bg-[#302326] p-2 text-sm"
              >
                <option value={0.5}>0.5× Slow</option>
                <option value={0.75}>0.75×</option>
                <option value={1}>1× Normal</option>
                <option value={1.5}>1.5×</option>
                <option value={2}>2× Fast</option>
              </select>
            </div>

            <div className="rounded-xl border border-white/10 bg-white/5 p-3">
              <label className="mb-2 block text-sm font-bold">🔄 Rotate</label>
              <button
                type="button"
                onClick={() => setRotation((v) => (v + 90) % 360)}
                className="w-full rounded-lg bg-[#861D2B] p-2 text-sm font-bold"
              >
                Rotate {rotation}°
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-white/5 p-3">
            <label className="mb-2 block text-sm font-bold">📝 Video ပေါ် စာတန်း</label>
            <input
              value={overlayText}
              onChange={(e) => setOverlayText(e.target.value)}
              maxLength={100}
              placeholder="Video ပေါ်မှာ ပြချင်တဲ့စာ..."
              className="w-full min-w-0 rounded-lg border border-white/10 bg-black/20 p-3 text-sm outline-none focus:border-[#B99558]"
            />
          </div>

          <section className="rounded-xl border border-white/10 bg-white/5 p-3">
            <h3 className="mb-2 font-bold text-[#E2C17D]">🖼️ Cover ပုံ</h3>
            <p className="mb-3 text-xs text-white/50">
              Video ကို ရပ်ထားတဲ့ လက်ရှိ Frame ကို Cover အဖြစ် ရွေးနိုင်ပါတယ်။
            </p>
            {coverPreview && (
              <img
                src={coverPreview}
                alt="Video cover preview"
                className="mb-3 max-h-48 w-full rounded-xl object-contain"
              />
            )}
            <button
              type="button"
              onClick={captureCover}
              className="w-full rounded-xl border border-[#B99558] p-3 text-sm font-bold"
            >
              {coverFile ? "Cover ပြန်ရွေးရန်" : "လက်ရှိ Frame ကို Cover ရွေးရန်"}
            </button>
          </section>
        </>
      )}
      <div className="rounded-2xl border border-white/10 bg-white/5 p-3">
        <label className="mb-2 block font-bold text-[#E2C17D]">
          ✍️ Caption / Hashtag
        </label>
        <textarea
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          placeholder="Video အကြောင်း ရေးပါ... #Pyinsara"
          maxLength={2000}
          rows={4}
          className="w-full min-w-0 rounded-xl border border-white/10 bg-black/20 p-3 text-sm outline-none focus:border-[#B99558]"
        />
        <p className="mt-1 text-right text-xs text-white/40">
          {caption.length}/2000
        </p>
      </div>

      <section className="space-y-3 rounded-2xl border border-white/10 bg-white/5 p-3">
        <h3 className="font-bold text-[#E2C17D]">⚙️ တင်မည့် Video Settings</h3>

        <div>
          <label className="mb-2 block text-sm">Privacy</label>
          <select
            value={privacy}
            onChange={(e) => setPrivacy(e.target.value)}
            className="w-full min-w-0 rounded-lg bg-[#302326] p-3 text-sm"
          >
            <option value="public">🌍 Public — လူတိုင်းကြည့်နိုင်သည်</option>
            <option value="private">🔒 Private — ကိုယ်တစ်ယောက်သာ</option>
          </select>
        </div>

        <label className="flex items-center justify-between gap-3 text-sm">
          <span>💬 Comment ခွင့်ပြုမည်</span>
          <input
            type="checkbox"
            checked={allowComments}
            onChange={(e) => setAllowComments(e.target.checked)}
            className="h-5 w-5 accent-[#B99558]"
          />
        </label>

        <label className="flex items-center justify-between gap-3 text-sm">
          <span>⬇️ Download ခွင့်ပြုမည်</span>
          <input
            type="checkbox"
            checked={allowDownload}
            onChange={(e) => setAllowDownload(e.target.checked)}
            className="h-5 w-5 accent-[#B99558]"
          />
        </label>
      </section>

      {message && (
        <p className="break-words rounded-xl bg-white/10 p-3 text-sm" role="status">
          {message}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/5 p-3">
        <span className="min-w-0 flex-1 text-xs text-white/50">
          {file ? "Video အသင့်ဖြစ်ပါပြီ" : "Video ရွေးချယ်ပါ"}
        </span>
        <button
          type="button"
          onClick={uploadVideo}
          disabled={!file || loading}
          className="shrink-0 rounded-xl bg-[#861D2B] px-6 py-3 font-bold text-white disabled:opacity-40"
        >
          {loading ? "တင်နေသည်..." : "Video တင်မည် ↑"}
        </button>
      </div>

      <p className="text-xs leading-5 text-white/40">
        Cover ပုံကို သီးခြားသိမ်းပါမယ်။ Filter၊ Speed၊ Rotate နဲ့ စာတန်းတို့က
        လက်ရှိမှာ Preview နဲ့ Settings အဖြစ်သာ သိမ်းထားပြီး မူရင်း Video ဖိုင်ကို
        ပြောင်းလဲထားခြင်း မရှိသေးပါ။
      </p>
    </div>
  );
}
