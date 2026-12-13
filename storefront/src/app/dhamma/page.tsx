"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import OwlLoader from "@/components/owl-loader";
import { useRouter } from "next/navigation";

type Book = {
  id: string;
  title: string;
  description: string | null;
  file_path: string;
  file_type: string;
  category?: string | null;
  author_name?: string | null;
  teacher_name?: string | null;
  download_allowed?: boolean;
  created_at: string;
};

type Media = {
  id: string;
  title: string;
  description: string | null;
  category: string | null;
  teacher_name: string | null;
  media_type: string;
  file_path: string | null;
  cover_path: string | null;
  youtube_url: string | null;
  download_allowed: boolean;
  content_status: string;
  scheduled_at: string | null;
  created_at: string;
};

type DownloadItem = {
  id: string;
  item_type: "book" | "media";
  item_id: string;
  downloaded_at: string;
};

type Tab = "all" | "books" | "audio" | "video" | "live" | "replay";

const tabs: { id: Tab; label: string }[] = [
  { id: "all", label: "အားလုံး" },
  { id: "books", label: "စာအုပ်များ" },
  { id: "audio", label: "အသံတရား" },
  { id: "video", label: "ဗီဒီယို" },
  { id: "live", label: "တိုက်ရိုက်" },
  { id: "replay", label: "ပြန်လည်ကြည့်ရှုရန်" },
];

function youtubeEmbed(url: string) {
  try {
    const parsed = new URL(url);
    let id = "";

    if (parsed.hostname.includes("youtu.be")) {
      id = parsed.pathname.slice(1);
    } else if (parsed.pathname.includes("/live/")) {
      id = parsed.pathname.split("/live/")[1]?.split("/")[0] || "";
    } else if (parsed.pathname.includes("/shorts/")) {
      id = parsed.pathname.split("/shorts/")[1]?.split("/")[0] || "";
    } else {
      id = parsed.searchParams.get("v") || "";
    }

    return id ? `https://www.youtube.com/embed/${id}` : "";
  } catch {
    return "";
  }
}

export default function DhammaPage() {
  const router = useRouter();

  const [books, setBooks] = useState<Book[]>([]);
  const [media, setMedia] = useState<Media[]>([]);
  const [downloads, setDownloads] = useState<DownloadItem[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<Tab>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Book | Media | null>(null);
  const [showDownloads, setShowDownloads] = useState(false);
  const [userId, setUserId] = useState("");

  const loadLibrary = useCallback(async () => {
    setLoading(true);
    setError("");

    const { data: auth, error: authError } =
      await supabase.auth.getUser();

    if (authError || !auth.user) {
      router.replace("/login");
      return;
    }

    setUserId(auth.user.id);

    const [bookResult, mediaResult, downloadResult] = await Promise.all([
      supabase
        .from("community_books")
        .select(
          "id,title,description,file_path,file_type,category,author_name,teacher_name,download_allowed,created_at"
        )
        .eq("is_active", true)
        .order("created_at", { ascending: false }),

      supabase
        .from("dhamma_media")
        .select(
          "id,title,description,category,teacher_name,media_type,file_path,cover_path,youtube_url,download_allowed,content_status,scheduled_at,created_at"
        )
        .eq("is_active", true)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: false }),

      supabase
        .from("dhamma_downloads")
        .select("id,item_type,item_id,downloaded_at")
        .eq("user_id", auth.user.id)
        .order("downloaded_at", { ascending: false }),
    ]);

    if (bookResult.error) {
      setError("စာအုပ်များ ဖတ်မရပါ။ " + bookResult.error.message);
    }

    if (mediaResult.error) {
      setError(
        "Media များ ဖတ်မရပါ။ " + mediaResult.error.message
      );
    }

    const bookRows = (bookResult.data || []) as Book[];
    const mediaRows = (mediaResult.data || []) as Media[];

    setBooks(bookRows);
    setMedia(mediaRows);
    setDownloads((downloadResult.data || []) as DownloadItem[]);

    const fileRequests = [
      ...bookRows.map(async (item) => {
        const { data } = await supabase.storage
          .from("community-books")
          .createSignedUrl(item.file_path, 3600);

        return data?.signedUrl
          ? [`book-${item.id}`, data.signedUrl] as const
          : null;
      }),

      ...mediaRows
        .filter((item) => item.file_path)
        .map(async (item) => {
          const { data } = await supabase.storage
            .from("dhamma-media")
            .createSignedUrl(item.file_path!, 3600);

          return data?.signedUrl
            ? [`media-${item.id}`, data.signedUrl] as const
            : null;
        }),
    ];

    const signed = await Promise.all(fileRequests);

    setUrls(
      Object.fromEntries(
        signed.filter(Boolean) as [string, string][]
      )
    );

    setLoading(false);
  }, [router]);

  useEffect(() => {
    const refreshFromRealtime = () => { void loadLibrary(); };
    window.addEventListener("pyinsara:data-changed", refreshFromRealtime);
    return () => window.removeEventListener("pyinsara:data-changed", refreshFromRealtime);
  }, [loadLibrary]);

  useEffect(() => {
    loadLibrary();
  }, [loadLibrary]);

  const filteredBooks = useMemo(() => {
    const term = search.trim().toLowerCase();

    if (tab !== "all" && tab !== "books") return [];

    return books.filter((item) => {
      const text = [
        item.title,
        item.description,
        item.category,
        item.author_name,
        item.teacher_name,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return !term || text.includes(term);
    });
  }, [books, search, tab]);

  const filteredMedia = useMemo(() => {
    const term = search.trim().toLowerCase();

    return media.filter((item) => {
      const type = item.media_type;

      const matchesTab =
        tab === "all" ||
        (tab === "audio" && type === "audio") ||
        (tab === "video" &&
          (type === "video" || type === "youtube_video")) ||
        (tab === "live" &&
          type === "youtube_live" &&
          item.content_status !== "ended") ||
        (tab === "replay" &&
          (type === "youtube_replay" ||
            (type === "youtube_live" &&
              item.content_status === "ended")));

      const text = [
        item.title,
        item.description,
        item.category,
        item.teacher_name,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return matchesTab && (!term || text.includes(term));
    });
  }, [media, search, tab]);

  const openItem = (item: Book | Media) => {
    setSelected(item);
  };

  const saveDownload = async (
    itemType: "book" | "media",
    itemId: string
  ) => {
    const key = `${itemType}-${itemId}`;
    const url = urls[key];

    if (!url) {
      alert("ဖိုင်ကို ဖွင့်မရသေးပါ။");
      return;
    }

    const item =
      itemType === "book"
        ? books.find((x) => x.id === itemId)
        : media.find((x) => x.id === itemId);

    const allowed = item?.download_allowed === true;

    if (!allowed) {
      alert("ဒီဖိုင်ကို Download လုပ်ခွင့် မပြုထားပါ။");
      return;
    }

    const { error: insertError } = await supabase
      .from("dhamma_downloads")
      .upsert(
        {
          user_id: userId,
          item_type: itemType,
          item_id: itemId,
        },
        { onConflict: "user_id,item_type,item_id" }
      );

    if (insertError) {
      alert("Download စာရင်းသိမ်းမရပါ။ " + insertError.message);
      return;
    }

    setDownloads((old) => {
      const exists = old.some(
        (x) => x.item_type === itemType && x.item_id === itemId
      );

      if (exists) return old;

      return [
        {
          id: `${itemType}-${itemId}`,
          item_type: itemType,
          item_id: itemId,
          downloaded_at: new Date().toISOString(),
        },
        ...old,
      ];
    });

    window.open(url, "_blank", "noopener,noreferrer");
  };

  const removeDownload = async (download: DownloadItem) => {
    const { error: deleteError } = await supabase
      .from("dhamma_downloads")
      .delete()
      .eq("id", download.id)
      .eq("user_id", userId);

    if (deleteError) {
      alert("စာရင်းဖျက်မရပါ။ " + deleteError.message);
      return;
    }

    setDownloads((old) => old.filter((x) => x.id !== download.id));
  };

  const downloadTitle = (item: DownloadItem) => {
    if (item.item_type === "book") {
      return books.find((x) => x.id === item.item_id)?.title || "စာအုပ်";
    }

    return media.find((x) => x.id === item.item_id)?.title || "Media";
  };

  const downloadUrl = (item: DownloadItem) =>
    urls[`${item.item_type}-${item.item_id}`] || "";

  const isBook = (item: Book | Media): item is Book =>
    "file_type" in item;

  const isMedia = (item: Book | Media): item is Media =>
    "media_type" in item;

  const renderMediaPlayer = (item: Media) => {
    if (
      item.media_type === "youtube_live" ||
      item.media_type === "youtube_replay" ||
      item.media_type === "youtube_video"
    ) {
      const embed = item.youtube_url
        ? youtubeEmbed(item.youtube_url)
        : "";

      return embed ? (
        <div className="aspect-video overflow-hidden rounded-2xl bg-black">
          <iframe
            src={embed}
            title={item.title}
            className="h-full w-full"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        </div>
      ) : (
        <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800">
          YouTube Link မှန်ကန်မှုကို စစ်ဆေးပေးပါ။
        </p>
      );
    }

    if (item.media_type === "audio") {
      return urls[`media-${item.id}`] ? (
        <audio
          controls
          preload="none"
          src={urls[`media-${item.id}`]}
          className="w-full"
        />
      ) : (
        <p className="text-sm text-amber-800">
          အသံဖိုင်ကို ဖွင့်မရသေးပါ။
        </p>
      );
    }

    return urls[`media-${item.id}`] ? (
      <video
        controls
        playsInline
        preload="metadata"
        src={urls[`media-${item.id}`]}
        className="aspect-video w-full rounded-2xl bg-black"
      />
    ) : (
      <p className="text-sm text-amber-800">
        ဗီဒီယိုဖိုင်ကို ဖွင့်မရသေးပါ။
      </p>
    );
  };

  const mediaLabel = (item: Media) => {
    if (item.media_type === "audio") return "အသံတရား";
    if (item.media_type === "video") return "ဗီဒီယို";
    if (item.media_type === "youtube_live") return "YouTube Live";
    if (item.media_type === "youtube_replay") return "Replay";
    return "YouTube Video";
  };

  const counts = {
    books: books.length,
    audio: media.filter((x) => x.media_type === "audio").length,
    video: media.filter(
      (x) => x.media_type === "video" || x.media_type === "youtube_video"
    ).length,
    live: media.filter(
      (x) => x.media_type === "youtube_live" && x.content_status !== "ended"
    ).length,
    replay: media.filter(
      (x) =>
        x.media_type === "youtube_replay" ||
        (x.media_type === "youtube_live" && x.content_status === "ended")
    ).length,
  };

  const visibleCount =
    filteredBooks.length + filteredMedia.length;

  const closeViewer = () => setSelected(null);

  useEffect(() => {
    if (!selected) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeViewer();
    };

    window.addEventListener("keydown", onKeyDown);

    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selected]);

  return (
    <main className="min-h-screen bg-[#f7f1e8] text-[#302326]">
      <section className="relative overflow-hidden bg-gradient-to-br from-[#25050b] via-[#650e20] to-[#941d35] px-5 py-14 text-white md:py-20">
        <div className="pointer-events-none absolute -right-10 -top-12 text-[240px] text-amber-200/10">
          ☸
        </div>

        <div className="relative mx-auto max-w-6xl">
          <p className="flex items-center gap-3 text-xs font-bold tracking-[0.3em] text-[#e6c17d]">
            <span className="h-px w-10 bg-[#e6c17d]" />
            PYINSARA DHAMMA
          </p>

          <div className="mt-8 text-5xl text-[#e6c17d]">❀</div>

          <h1 className="mt-4 text-4xl font-black tracking-wide md:text-6xl">
            သစ္စာဓမ္မ
          </h1>

          <p className="mt-5 max-w-2xl text-sm leading-8 text-rose-100 md:text-base">
            ဓမ္မစာပေများ ဖတ်ရှုလေ့လာခြင်း၊ တရားတော်များ နားဆင်ခြင်း၊
            ဗီဒီယိုများနှင့် တိုက်ရိုက်တရားပွဲများကို Pyinsara ထဲမှာပင်
            အေးချမ်းစွာ လေ့လာနိုင်ပါသည်။
          </p>

          <div className="mt-8 flex flex-wrap gap-3">
            <span className="rounded-full border border-amber-300/40 bg-white/10 px-4 py-2 text-sm text-amber-100">
              ▤ စာအုပ် {counts.books}
            </span>
            <span className="rounded-full border border-amber-300/40 bg-white/10 px-4 py-2 text-sm text-amber-100">
              ♫ Audio {counts.audio}
            </span>
            <span className="rounded-full border border-amber-300/40 bg-white/10 px-4 py-2 text-sm text-amber-100">
              ▷ Video {counts.video}
            </span>
            <span className="rounded-full border border-amber-300/40 bg-white/10 px-4 py-2 text-sm text-amber-100">
              ● Live {counts.live}
            </span>
          </div>

          <div className="mt-10 h-px bg-gradient-to-r from-transparent via-amber-300/60 to-transparent" />

          <p className="mt-5 text-xs tracking-wide text-amber-200/80">
            ဓမ္မကို လေ့လာခြင်းသည် စိတ်၏အလင်းရောင်
          </p>
        </div>
      </section>

      <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 md:px-8 md:py-12">
        <section className="rounded-3xl border border-[#e5d5b5] bg-white p-5 shadow-[0_12px_40px_rgba(75,30,15,0.06)] md:p-7">
          <div className="flex flex-col gap-4 md:flex-row">
            <div className="relative flex-1">
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="စာအုပ်၊ တရားတော်၊ ဆရာတော်အမည် ရှာရန်..."
                className="w-full rounded-2xl border border-[#B99558]/60 bg-[#F7F1E8] py-4 pl-4 pr-20 text-sm text-[#302326] outline-none transition focus:border-[#861D2B] focus:ring-2 focus:ring-[#B99558]/20"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="absolute right-11 top-1/2 -translate-y-1/2 text-stone-400"
                  aria-label="Clear search"
                >
                  ✕
                </button>
              )}
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xl text-[#861D2B]">
                🔍
              </span>
            </div>

            <button
              onClick={() => setShowDownloads((value) => !value)}
              className={`rounded-2xl px-5 py-3 text-sm font-bold transition ${
                showDownloads
                  ? "bg-[#650e20] text-white"
                  : "border border-[#e5d5b5] bg-[#faf5eb] text-[#650e20]"
              }`}
            >
              ♧ ကျွန်ုပ်သိမ်းထားသောဖိုင်များ ({downloads.length})
            </button>
          </div>

          <div className="mt-5 flex gap-2 overflow-x-auto pb-2">
            {tabs.map((item) => (
              <button
                key={item.id}
                onClick={() => {
                  setTab(item.id);
                  setShowDownloads(false);
                }}
                className={`shrink-0 rounded-xl px-5 py-3 text-sm font-bold transition ${
                  tab === item.id && !showDownloads
                    ? "bg-[#650e20] text-white shadow-lg shadow-red-950/15"
                    : "bg-[#f7f1e8] text-[#704b36] hover:bg-amber-100"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <p className="mt-3 text-xs text-[#987b5b]">
            ရှာဖွေတွေ့ရှိမှု {showDownloads ? downloads.length : visibleCount} ခု
          </p>
        </section>

        {error && (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <OwlLoader className="!min-h-[180px]" />
        ) : showDownloads ? (
          <section className="space-y-5">
            <div>
              <p className="text-[10px] font-bold tracking-[0.3em] text-amber-700">
                MY DHAMMA COLLECTION
              </p>
              <h2 className="mt-2 text-2xl font-black text-[#650b18]">
                ကျွန်ုပ်သိမ်းထားသောဖိုင်များ
              </h2>
            </div>

            {downloads.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-amber-300 bg-white p-12 text-center">
                <div className="text-5xl text-amber-500">♧</div>
                <p className="mt-4 text-sm text-gray-500">
                  သိမ်းထားသောဖိုင် မရှိသေးပါ။
                </p>
              </div>
            ) : (
              <div className="grid gap-3">
                {downloads.map((item) => (
                  <article
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#e6d5b5] bg-white p-4"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-amber-700">
                        {item.item_type === "book" ? "စာအုပ်" : "Media"}
                      </p>
                      <h3 className="mt-1 break-words font-bold text-[#650b18]">
                        {downloadTitle(item)}
                      </h3>
                      <p className="mt-1 text-xs text-gray-400">
                        {new Date(item.downloaded_at).toLocaleDateString()}
                      </p>
                    </div>

                    <div className="flex gap-2">
                      {downloadUrl(item) && (
                        <a
                          href={downloadUrl(item)}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-xl bg-[#650e20] px-4 py-2 text-xs font-bold text-white"
                        >
                          ဖွင့်ရန် ↗
                        </a>
                      )}
                      <button
                        onClick={() => removeDownload(item)}
                        className="rounded-xl border border-red-200 px-4 py-2 text-xs font-bold text-red-700"
                      >
                        ဖယ်ရှား
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        ) : (
          <>
            {filteredMedia.length > 0 && (
              <section className="space-y-5">
                <div className="flex items-end justify-between">
                  <div>
                    <p className="text-[10px] font-bold tracking-[0.3em] text-amber-700">
                      LISTEN • WATCH • LEARN
                    </p>
                    <h2 className="mt-2 text-2xl font-black text-[#650b18] md:text-3xl">
                      တရားတော်များနှင့် ဗီဒီယိုများ
                    </h2>
                  </div>
                  <span className="text-2xl text-amber-600">♫</span>
                </div>

                <div className="grid gap-5 md:grid-cols-2">
                  {filteredMedia.map((item) => (
                    <article
                      key={item.id}
                      className="overflow-hidden rounded-3xl border border-[#e6d5b5] bg-white shadow-[0_10px_30px_rgba(60,20,10,0.06)]"
                    >
                      <div className="flex items-center gap-4 bg-gradient-to-r from-[#35060d] to-[#851525] p-5 text-white">
                        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-amber-300/40 bg-white/10 text-2xl text-amber-300">
                          {item.media_type === "audio" ? "♫" : "▷"}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-[10px] font-bold tracking-[0.2em] text-amber-300">
                            {mediaLabel(item)}
                          </p>
                          <h3 className="mt-2 break-words text-lg font-bold">
                            {item.title}
                          </h3>
                          {item.teacher_name && (
                            <p className="mt-1 text-xs text-rose-100">
                              {item.teacher_name}
                            </p>
                          )}
                        </div>
                        {item.media_type === "youtube_live" &&
                          item.content_status !== "ended" && (
                            <span className="rounded-full bg-red-600 px-3 py-1 text-[10px] font-black">
                              LIVE
                            </span>
                          )}
                      </div>

                      <div className="space-y-4 p-5">
                        {item.description && (
                          <p className="whitespace-pre-wrap text-sm leading-7 text-gray-600">
                            {item.description}
                          </p>
                        )}

                        {item.scheduled_at && (
                          <p className="text-xs text-[#987b5b]">
                            အချိန်ဇယား -{" "}
                            {new Date(item.scheduled_at).toLocaleString()}
                          </p>
                        )}

                        {renderMediaPlayer(item)}

                        <div className="flex flex-wrap gap-2">
                          <button
                            onClick={() => openItem(item)}
                            className="rounded-xl bg-[#650e20] px-4 py-3 text-xs font-bold text-white"
                          >
                            အသေးစိတ်ကြည့်ရန်
                          </button>

                          {item.download_allowed &&
                            item.file_path &&
                            item.media_type === "audio" && (
                              <button
                                onClick={() =>
                                  saveDownload("media", item.id)
                                }
                                className="rounded-xl border border-[#d9c39a] px-4 py-3 text-xs font-bold text-[#650e20]"
                              >
                                Download
                              </button>
                            )}
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )}

            {filteredBooks.length > 0 && (
              <section className="space-y-5">
                <div className="flex items-end justify-between">
                  <div>
                    <p className="text-[10px] font-bold tracking-[0.3em] text-amber-700">
                      DHAMMA KNOWLEDGE
                    </p>
                    <h2 className="mt-2 text-2xl font-black text-[#650b18] md:text-3xl">
                      ဓမ္မစာအုပ်များ
                    </h2>
                  </div>
                  <span className="text-2xl text-amber-600">▤</span>
                </div>

                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredBooks.map((item) => (
                    <article
                      key={item.id}
                      className="overflow-hidden rounded-3xl border border-[#e6d5b5] bg-white shadow-[0_10px_30px_rgba(60,20,10,0.06)] transition hover:-translate-y-1 hover:shadow-xl"
                    >
                      <div className="relative flex h-44 flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-[#35060d] via-[#71101e] to-[#9c2935] text-white">
                        <div className="absolute -right-4 -top-10 text-[150px] text-amber-200/10">
                          ☸
                        </div>
                        <div className="relative flex h-20 w-16 items-center justify-center rounded-r-xl border-l-4 border-amber-300 bg-gradient-to-r from-[#f5e6c4] to-[#fff8e8] text-4xl text-[#7b1720] shadow-2xl">
                          ▤
                        </div>
                        <span className="relative mt-4 rounded-full border border-amber-300/40 px-4 py-1 text-[10px] font-bold tracking-[0.2em] text-amber-200">
                          {item.file_type.toUpperCase()} DHAMMA BOOK
                        </span>
                      </div>

                      <div className="space-y-4 p-5">
                        <h3 className="break-words text-lg font-bold leading-7 text-[#650b18]">
                          {item.title}
                        </h3>

                        {(item.author_name || item.teacher_name) && (
                          <p className="text-xs text-amber-800">
                            {item.author_name || item.teacher_name}
                          </p>
                        )}

                        {item.description && (
                          <p className="line-clamp-3 whitespace-pre-wrap text-sm leading-6 text-gray-600">
                            {item.description}
                          </p>
                        )}

                        <p className="text-xs text-[#a28a70]">
                          {new Date(item.created_at).toLocaleDateString()}
                        </p>

                        <button
                          onClick={() => openItem(item)}
                          disabled={!urls[`book-${item.id}`]}
                          className="w-full rounded-xl bg-gradient-to-r from-[#650b18] to-[#9b1b2b] px-4 py-3.5 text-sm font-bold text-white shadow-lg transition hover:brightness-110 disabled:opacity-50"
                        >
                          စာအုပ်ဖတ်ရှုမည် ↗
                        </button>

                        {item.download_allowed && (
                          <button
                            onClick={() => saveDownload("book", item.id)}
                            disabled={!urls[`book-${item.id}`]}
                            className="w-full rounded-xl border border-[#d9c39a] px-4 py-3 text-sm font-bold text-[#650b18] disabled:opacity-50"
                          >
                            Download သိမ်းမည်
                          </button>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )}

            {visibleCount === 0 && (
              <div className="rounded-3xl border border-dashed border-amber-300 bg-white px-6 py-16 text-center">
                <div className="text-6xl text-amber-500">☸</div>
                <h2 className="mt-5 text-2xl font-bold text-[#710e1d]">
                  ဓမ္မဖိုင် မတွေ့ပါ
                </h2>
                <p className="mt-3 text-sm text-gray-500">
                  ရှာဖွေမှု သို့မဟုတ် အမျိုးအစားကို ပြောင်းကြည့်ပါ။
                </p>
              </div>
            )}
          </>
        )}

        <footer className="border-t border-[#e5d5b5] py-8 text-center">
          <div className="text-2xl text-amber-600">❁</div>
          <p className="mt-2 text-xs font-bold tracking-[0.25em] text-[#8a674b]">
            PYINSARA • သစ္စာဓမ္မ
          </p>
          <p className="mt-2 text-xs text-[#ad967a]">
            တရားဓမ္မဖြင့် စိတ်အေးချမ်းကြပါစေ
          </p>
        </footer>
      </div>

      {selected && (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-black/85 p-3 md:p-6"
          role="dialog"
          aria-modal="true"
        >
          <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between gap-3 bg-[#4a0710] px-5 py-4 text-white">
              <div className="min-w-0">
                <p className="text-[10px] font-bold tracking-widest text-amber-300">
                  သစ္စာဓမ္မ စာကြည့်တိုက်
                </p>
                <h2 className="truncate font-bold">{selected.title}</h2>
              </div>

              <button
                onClick={closeViewer}
                className="shrink-0 rounded-xl border border-amber-300/40 px-4 py-2 text-sm font-bold text-amber-100 hover:bg-white/10"
              >
                ✕ ပိတ်မည်
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-auto bg-gray-100 p-3 md:p-5">
              {isBook(selected) ? (
                urls[`book-${selected.id}`] ? (
                  <iframe
                    src={urls[`book-${selected.id}`]}
                    title={selected.title}
                    className="h-full min-h-[65vh] w-full bg-white"
                  />
                ) : (
                  <p className="p-8 text-center text-gray-600">
                    စာအုပ်ဖိုင်ကို ဖွင့်မရသေးပါ။
                  </p>
                )
              ) : isMedia(selected) ? (
                renderMediaPlayer(selected)
              ) : null}
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t p-3">
              {isBook(selected) && urls[`book-${selected.id}`] && (
                <a
                  href={urls[`book-${selected.id}`]}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-xl bg-[#710e1d] px-5 py-3 text-sm font-bold text-white"
                >
                  သီးခြားဖွင့်ရန် ↗
                </a>
              )}

              {isBook(selected) && selected.download_allowed && (
                <button
                  onClick={() => saveDownload("book", selected.id)}
                  className="rounded-xl border border-[#d9c39a] px-5 py-3 text-sm font-bold text-[#650b18]"
                >
                  Download
                </button>
              )}

              {isMedia(selected) &&
                selected.download_allowed &&
                selected.file_path &&
                selected.media_type === "audio" && (
                  <button
                    onClick={() => saveDownload("media", selected.id)}
                    className="rounded-xl border border-[#d9c39a] px-5 py-3 text-sm font-bold text-[#650b18]"
                  >
                    Download
                  </button>
                )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
