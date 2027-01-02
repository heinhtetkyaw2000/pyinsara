"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import OwlLoader from "@/components/owl-loader";
import { useRouter } from "next/navigation";
import { thitsarparamiBooks } from "@/lib/thitsarparami-books";
import { thitsarparamiTalks } from "@/lib/thitsarparami-talks";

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
  cover_path?: string | null;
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

function youtubeId(url: string) {
  try {
    const parsed = new URL(url);
    let id = "";

    if (parsed.hostname.includes("youtu.be")) {
      id = parsed.pathname.slice(1);
    } else if (parsed.pathname.includes("/live/")) {
      id = parsed.pathname.split("/live/")[1]?.split("/")[0] || "";
    } else if (parsed.pathname.includes("/shorts/")) {
      id = parsed.pathname.split("/shorts/")[1]?.split("/")[0] || "";
    } else if (parsed.pathname.includes("/embed/")) {
      id = parsed.pathname.split("/embed/")[1]?.split("/")[0] || "";
    } else {
      id = parsed.searchParams.get("v") || "";
    }

    return id.split(/[?&#/]/)[0] || "";
  } catch {
    return "";
  }
}

function youtubeEmbed(url: string) {
  const id = youtubeId(url);
  return id ? `https://www.youtube.com/embed/${id}` : "";
}

// ပိုင်ရှင်က embed ပိတ်ထားသော YouTube ဗီဒီယိုများကို app က အလိုအလျောက် ဖျောက်သည်။
// oEmbed စစ်ဆေးမှုရလဒ်ကို localStorage တွင် ၇ ရက် cache သိမ်းသည်။
const YOUTUBE_EMBED_CACHE_KEY = "pyinsara-youtube-embed-v1";
const YOUTUBE_EMBED_CACHE_TTL = 7 * 24 * 60 * 60 * 1000;
type YoutubeEmbedCache = Record<string, { ok: boolean; at: number }>;

function readYoutubeEmbedCache(): YoutubeEmbedCache {
  try {
    const raw = window.localStorage.getItem(YOUTUBE_EMBED_CACHE_KEY);
    const parsed = raw ? (JSON.parse(raw) as YoutubeEmbedCache) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

// Admin အဟောင်းက "live"/"replay" သိမ်းခဲ့သည်ကို customer တန်ဖိုးများသို့ ညှိပေးသည်။
function normalizeMediaType(type: string) {
  if (type === "live") return "youtube_live";
  if (type === "replay") return "youtube_replay";
  return type;
}

const OFFLINE_CACHE = "pyinsara-dhamma-offline-v1";
const offlineKey = (itemType: string, itemId: string) =>
  `${window.location.origin}/__dhamma_offline__/${itemType}-${itemId}`;

// ── သစ္စာပါရမီ ဖိုင်များ: CORS မရှိလို့ ကိုယ့် proxy ကနေပဲ ဖတ်/သိမ်းသည် ──
function proxyFileUrl(url: string, download = false, filename = "") {
  try {
    if (new URL(url).hostname !== "fileapi.thitsarparami.org") return url;
  } catch {
    return url;
  }
  const params = new URLSearchParams({ url });
  if (download) params.set("download", "1");
  if (filename) params.set("filename", filename);
  return `/api/dhamma-pdf?${params.toString()}`;
}

async function downloadFileToPhone(
  url: string,
  title: string,
  ext: string,
  onProgress: (pct: number | null) => void,
) {
  const filename = `${title.replace(/[\\/:*?"<>|]/g, "").trim().slice(0, 100) || "dhamma"}${ext}`;
  const source = proxyFileUrl(url, true, filename);
  try {
    const response = await fetch(source);
    if (!response.ok || !response.body) throw new Error("download failed");
    const total = Number(response.headers.get("content-length") || 0);
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let loaded = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        loaded += value.length;
        onProgress(total > 0 ? Math.min(99, Math.round((loaded / total) * 100)) : null);
      }
    }
    const type =
      response.headers.get("content-type") ||
      (ext === ".mp3" ? "audio/mpeg" : "application/pdf");
    const blob = new Blob(chunks as BlobPart[], { type });
    const file = new File([blob], filename, { type });
    const nav = navigator as Navigator & {
      canShare?: (data: { files: File[] }) => boolean;
    };
    if (nav.canShare?.({ files: [file] }) && nav.share) {
      await nav.share({ files: [file], title });
      return;
    }
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") return;
    // Blob နဲ့ သိမ်းမရရင် attachment proxy ကို ဖွင့်ပေးသည် (download manager က ယူလိမ့်မည်)။
    window.open(source, "_blank", "noopener");
  }
}

const PDFJS_CDN = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174";
let pdfJsPromise: Promise<any> | null = null;
function loadPdfJs(): Promise<any> {
  if (!pdfJsPromise) {
    pdfJsPromise = new Promise((resolve, reject) => {
      const win = window as any;
      if (win.pdfjsLib) return resolve(win.pdfjsLib);
      const script = document.createElement("script");
      script.src = `${PDFJS_CDN}/pdf.min.js`;
      script.onload = () => {
        if (win.pdfjsLib) {
          win.pdfjsLib.GlobalWorkerOptions.workerSrc = `${PDFJS_CDN}/pdf.worker.min.js`;
          resolve(win.pdfjsLib);
        } else reject(new Error("pdf.js load failed"));
      };
      script.onerror = () => {
        pdfJsPromise = null;
        reject(new Error("pdf.js load failed"));
      };
      document.head.appendChild(script);
    });
  }
  return pdfJsPromise;
}

function PdfViewer({
  title,
  url,
  minimized,
  onMinimize,
  onPageChange,
  onClose,
}: {
  title: string;
  url: string;
  minimized: boolean;
  onMinimize: () => void;
  onPageChange: (page: number, total: number) => void;
  onClose: () => void;
}) {
  const [numPages, setNumPages] = useState(0);
  const [progress, setProgress] = useState<number | null>(0);
  const [error, setError] = useState("");
  const [zoom, setZoom] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [saving, setSaving] = useState<number | null | undefined>(undefined);
  const [copyProgress, setCopyProgress] = useState<number | null>(null);
  const [copyNotice, setCopyNotice] = useState("");
  const copyNoticeTimer = useRef<number | undefined>(undefined);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const pageEls = useRef<(HTMLDivElement | null)[]>([]);
  const pdfRef = useRef<any>(null);
  const renderedRef = useRef<Set<number>>(new Set());
  const renderingRef = useRef<Set<number>>(new Set());
  const zoomRef = useRef(1);
  zoomRef.current = zoom;

  useEffect(() => {
    let cancelled = false;
    let loadingTask: any = null;
    setNumPages(0);
    setProgress(0);
    setError("");
    renderedRef.current.clear();
    renderingRef.current.clear();
    (async () => {
      try {
        const pdfjs = await loadPdfJs();
        loadingTask = pdfjs.getDocument({
          url: proxyFileUrl(url),
          disableAutoFetch: true,
          rangeChunkSize: 262144,
        });
        loadingTask.onProgress = (p: { loaded: number; total: number }) => {
          if (!cancelled && p.total > 0)
            setProgress(Math.min(100, Math.round((p.loaded / p.total) * 100)));
        };
        const pdf = await loadingTask.promise;
        if (cancelled) return;
        pdfRef.current = pdf;
        setNumPages(pdf.numPages);
        onPageChange(1, pdf.numPages);
        setProgress(null);
      } catch {
        if (!cancelled)
          setError("စာအုပ်ကို ဖွင့်လို့ မရပါ။ အင်တာနက် စစ်ပြီး ထပ်ကြိုးစားပါ။");
      }
    })();
    return () => {
      cancelled = true;
      pdfRef.current = null;
      loadingTask?.destroy?.().catch(() => undefined);
    };
  }, [url, reloadKey, onPageChange]);

  const renderPage = useCallback(async (pageNo: number) => {
    const pdf = pdfRef.current;
    const el = pageEls.current[pageNo - 1];
    if (!pdf || !el || renderedRef.current.has(pageNo) || renderingRef.current.has(pageNo))
      return;
    renderingRef.current.add(pageNo);
    try {
      const page = await pdf.getPage(pageNo);
      const base = page.getViewport({ scale: 1 });
      const cssWidth = el.clientWidth || 360;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const viewport = page.getViewport({ scale: (cssWidth * dpr) / base.width });
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      canvas.style.width = "100%";
      canvas.style.height = "auto";
      canvas.style.display = "block";
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      el.replaceChildren(canvas);
      await page.render({ canvasContext: ctx, viewport }).promise;
      renderedRef.current.add(pageNo);
    } catch {
      // စာမျက်နှာ တစ်ခုခု မပေါ်ရင် scroll လုပ်တဲ့အခါ ပြန်ကြိုးစားမည်။
    } finally {
      renderingRef.current.delete(pageNo);
    }
  }, []);

  useEffect(() => {
    if (!numPages) return;
    renderedRef.current.clear();
    for (const el of pageEls.current) el?.replaceChildren();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const pageNo = Number((entry.target as HTMLElement).dataset.page);
            if (pageNo) void renderPage(pageNo);
          }
        }
      },
      { root: scrollRef.current, rootMargin: "800px 0px" },
    );
    for (const el of pageEls.current) if (el) observer.observe(el);
    return () => observer.disconnect();
  }, [numPages, zoom, renderPage]);

  const scrollTicking = useRef(false);
  const handleScroll = () => {
    if (scrollTicking.current || !numPages) return;
    scrollTicking.current = true;
    requestAnimationFrame(() => {
      scrollTicking.current = false;
      const box = scrollRef.current;
      if (!box) return;
      const mark = box.scrollTop + box.clientHeight / 3;
      let current = 1;
      for (let i = 0; i < pageEls.current.length; i += 1) {
        const el = pageEls.current[i];
        if (el && el.offsetTop <= mark) current = i + 1;
        else if (el) break;
      }
      onPageChange(current, numPages);
    });
  };

  const save = async () => {
    if (saving !== undefined) return;
    setSaving(null);
    await downloadFileToPhone(url, title, ".pdf", setSaving);
    setSaving(undefined);
  };

  const showCopyNotice = (message: string) => {
    setCopyNotice(message);
    window.clearTimeout(copyNoticeTimer.current);
    copyNoticeTimer.current = window.setTimeout(() => setCopyNotice(""), 5000);
  };

  const copyText = async () => {
    const pdf = pdfRef.current;
    if (copyProgress !== null) return;
    if (!pdf || !numPages) {
      showCopyNotice("စာအုပ် ဖွင့်ပြီးမှ စာသား ကူးပေးပါ။");
      return;
    }
    setCopyProgress(0);
    setCopyNotice("");
    try {
      const pages: string[] = [];
      for (let pageNo = 1; pageNo <= pdf.numPages; pageNo += 1) {
        const page = await pdf.getPage(pageNo);
        const content = await page.getTextContent();
        let pageText = "";
        for (const item of content.items) {
          if (!("str" in item)) continue;
          pageText += item.str;
          if (item.hasEOL) pageText += "\n";
        }
        if (pageText.trim()) pages.push(pageText.trim());
        setCopyProgress(Math.round((pageNo / pdf.numPages) * 100));
      }
      const text = pages.join("\n\n").trim();
      if (!text) {
        showCopyNotice(
          "ဒီစာအုပ်မှာ ကူးလို့ရတဲ့ စာသား မရှိပါ။ scan ဖတ်ထားတဲ့ စာမျက်နှာတွေ ဖြစ်နိုင်ပါတယ်။",
        );
        return;
      }
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        const textarea = document.createElement("textarea");
        textarea.value = text;
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        const copied = document.execCommand("copy");
        textarea.remove();
        if (!copied) throw new Error("copy failed");
      }
      showCopyNotice(
        `စာသား ${text.length.toLocaleString("my-MM")} လုံး ကူးပြီးပါပြီ။`,
      );
    } catch {
      showCopyNotice("စာသား ကူးလို့ မရပါ။ ထပ်ကြိုးစားပေးပါ။");
    } finally {
      setCopyProgress(null);
    }
  };

  return (
    <div
      className={`fixed inset-0 z-[60] flex flex-col bg-[#f3ead9] ${minimized ? "invisible pointer-events-none" : ""}`}
      role="dialog"
      aria-modal={!minimized}
      aria-hidden={minimized}
      aria-label={title}
    >
      <div className="sticky top-0 z-10 flex shrink-0 items-center gap-1.5 bg-gradient-to-r from-[#541522] to-[#791e30] px-2 py-2.5 text-white">
        <h2 className="min-w-0 flex-1 truncate text-sm font-bold leading-6">{title}</h2>
        {numPages > 0 && (
          <span className="shrink-0 text-[11px] font-bold text-[#f3dfae]">
            {numPages} ရွက်
          </span>
        )}
        <button
          type="button"
          aria-label="သေးအောင်"
          onClick={() => setZoom((z) => Math.max(0.7, Math.round((z - 0.2) * 10) / 10))}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#e2c17d]/50 font-bold text-[#f3dfae] active:scale-[0.97]"
        >
          −
        </button>
        <span className="w-9 shrink-0 text-center text-[10px] font-bold text-[#f3dfae]">
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          aria-label="ကြီးအောင်"
          onClick={() => setZoom((z) => Math.min(2.6, Math.round((z + 0.2) * 10) / 10))}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#e2c17d]/50 font-bold text-[#f3dfae] active:scale-[0.97]"
        >
          +
        </button>
        <button
          type="button"
          onClick={copyText}
          disabled={copyProgress !== null || numPages === 0}
          className="h-8 shrink-0 whitespace-nowrap rounded-full border border-[#e2c17d]/50 px-2 text-[10px] font-black text-[#f3dfae] active:scale-[0.97] disabled:opacity-60"
        >
          {copyProgress === null ? "စာသားကူးရန်" : `ကူးနေသည် ${copyProgress}%`}
        </button>
        <button
          type="button"
          onClick={save}
          disabled={saving !== undefined}
          className="h-8 shrink-0 whitespace-nowrap rounded-full bg-[#e2c17d] px-2 text-[10px] font-black text-[#541522] active:scale-[0.97] disabled:opacity-60"
        >
          {saving === undefined
            ? "သိမ်းရန်"
            : saving === null
              ? "သိမ်းနေသည်…"
              : `သိမ်းနေသည် ${saving}%`}
        </button>
        <button
          type="button"
          onClick={onMinimize}
          aria-label="အပေါ်မှာ သိမ်းထားရန်"
          className="h-8 shrink-0 whitespace-nowrap rounded-full border border-[#e2c17d]/50 px-2 text-[10px] font-black text-[#f3dfae] active:scale-[0.97]"
        >
          ⌄ သိမ်း
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="ပိတ်ရန်"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#e2c17d]/50 font-bold text-[#f3dfae] active:scale-[0.97]"
        >
          ✕
        </button>
      </div>

      <div ref={scrollRef} onScroll={handleScroll} className="min-h-0 flex-1 overflow-auto px-0 py-1">
        {error ? (
          <div className="mx-auto mt-16 max-w-xs text-center">
            <p className="text-sm font-bold leading-6 text-[#541522]">{error}</p>
            <button
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              className="mt-4 h-10 rounded-full bg-[#541522] px-5 text-sm font-bold text-[#f3dfae] active:scale-[0.98]"
            >
              ထပ်ကြိုးစားရန်
            </button>
          </div>
        ) : numPages === 0 ? (
          <div className="mx-auto mt-16 max-w-xs text-center">
            <p className="text-sm font-bold text-[#541522]">
              စာအုပ် ဖွင့်နေသည်{progress ? `… ${progress}%` : "…"}
            </p>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#541522]/15">
              <div
                className="h-full rounded-full bg-[#791e30] transition-all"
                style={{ width: `${progress ?? 10}%` }}
              />
            </div>
            <p className="mt-2 text-[11px] leading-4 text-stone-500">
              စာအုပ်ကြီးရင် ခဏ စောင့်ပေးပါ။
            </p>
          </div>
        ) : (
          Array.from({ length: numPages }, (_, i) => i + 1).map((pageNo) => (
            <div
              key={`${reloadKey}-${pageNo}`}
              data-page={pageNo}
              ref={(el) => {
                pageEls.current[pageNo - 1] = el;
              }}
              className="mb-1 overflow-hidden rounded-none bg-white"
              style={{
                width: `${zoom * 100}%`,
                maxWidth: zoom > 1 ? "none" : 900,
                marginInline: zoom > 1 ? undefined : "auto",
                aspectRatio: "1 / 1.414",
              }}
            />
          ))
        )}
      </div>
      {copyNotice && (
        <div
          role="status"
          className="pointer-events-none absolute inset-x-4 bottom-6 z-10 mx-auto max-w-sm rounded-full bg-[#541522] px-4 py-2.5 text-center text-xs font-bold leading-5 text-[#f3dfae] shadow-lg"
        >
          {copyNotice}
        </div>
      )}
    </div>
  );
}

const dhammaVideoGroups: { person: string; videos: { id: string; title: string }[] }[] = [
  {
    person: "ဒေါက်တာစိုးလွင်",
    videos: [
      { id: "rgh9M02N0u8", title: "ဥပါဒါန်အကြောင်း" },
      { id: "ALKCnTF5g_Y", title: "ကံတက်ခြင်းနှင့် အရှိန်သဘောတရား" },
      { id: "URO7XvqzRkg", title: "လောကဓံကို ရင်ဆိုင်ရန် စိတ်ကို လေ့ကျင့်ခြင်း" },
      { id: "5opxirDf6tk", title: "အတတ်ပညာနှင့် အသိပညာ" },
      { id: "6FnTvvxt_c0", title: "အတ္တနှင့် အနတ္တ သဘောတရား" },
      { id: "NnjmqdaHjXU", title: "လူမိုက်နှစ်ထပ်ကွမ်းနှင့် သောတာပန်" },
      { id: "l15zPc8oqmw", title: "အမှားကို မကြောက်နဲ့၊ အမှားမပြင်ရဲမှာသာ ကြောက်" },
      { id: "h1r-wHFQiGk", title: "ပဌာန်းရွတ်ခြင်းနှင့် စေတနာ" },
      { id: "lGfVpL9OHw4", title: "စိတ်စွမ်းအားနှင့် လွတ်မြောက်ခြင်းချမ်းသာ" },
      { id: "bvW2To3CKSQ", title: "စိတ်ကို နားလည်ခြင်းနှင့် သတိထားနည်း" },
      { id: "a89AlH1yGmk", title: "စိတ်က ရုပ်ကို ဦးဆောင်ပုံ | Dr. Soe Lwin #Shorts" },
      { id: "7EuRhHSVmvo", title: "\"အားလုံးကိုကျော်ဖြတ်ကြမယ်\" Dr. Soe Lwin (Mandalay), Zoom Online, ၁-၁-၂၀၂၇" },
      { id: "iekmiXqSDbs", title: "06＂တရားလည်းစကား၊ စကားလည်းတရား ၃ Q&A＂တရားတော် Dr. Soe Lwin ကမ္ဘောဇဟင်္သာဟိုတယ်၊ ပဲခူးမြို့ ၊ ၃-၇-၂၀၂၆" },
      { id: "mBSh6LF2l0E", title: "\"နှစ်သစ်မှာ အမြင်သစ်နှင့် ဘဝသစ်တွေစကြမယ်\" Dr. Soe Lwin (Mandalay), Zoom Online, ၃၁-၁၂-၂၀၂၆" },
      { id: "cz0_myvhwkU", title: "\"အယောင်ဆောင်လှည့်ဖျား ခန္ဓာငါးပါး\" Dr. Soe Lwin, Zoom Online, ၂၇-၁၂-၂၀၂၆" },
      { id: "OB3USqHfDIs", title: "02 \"ဆင်းရဲချမ်းသာ ဝေဒနာ နှင့် ဉာဏ် Q&A\" Dr. Soe Lwin, Zoom Online, ၂၆-၁၂-၂၀၂၆" },
      { id: "mlK5AEBWa7U", title: "\"မကောင်းမှုရှောင်ကောင်းမှုဆောင် ဖြူအောင်စိတ်ကိုထား\" Dr. Soe Lwin, Zoom Online, ၂၉-၁၁-၂၀၂၆" },
      { id: "jfGkr96l-XI", title: "47 \"သညာသိ၊ ဝိညာဏ်သိ၊ ပညာသိ အပိုင်း ၂၅\" Dr. Soe Lwin ဓမ္မလမ်းရန်ကုန်စင်တာ ၂၆-၁၂-၂၀၂၆" },
      { id: "EX-aNMhi8eA", title: "49 \"သညာသိ၊ ဝိညာဏ်သိ အပိုင်း ၂၆  ဝိပဿနာရှုနည်း မူသေစည်း\" Dr. Soe Lwin ဓမ္မလမ်းရန်ကုန်စင်တာ ၂၇-၁၂-၂၀၂၆" },
      { id: "XBaquf4a71M", title: "01 \"ဆင်းရဲချမ်းသာ ဝေဒနာ နှင့် ဉာဏ်\" Dr. Soe Lwin, Zoom Online, ၂၆-၁၂-၂၀၂၆" },
      { id: "V1baPOdh-Ec", title: "29＂သညာသိ၊ ၀ိညာဏ်သိ၊ ပညာသိ  ၁၅ ＂ တရားတော် Dr. Soe Lwin (Mandalay) ရန်ကုန်ဓမ္မလမ်းစင်တာ ၂၅-၇-၂၀၂၆" },
      { id: "QXu_lzAYjMo", title: "30＂သညာသိ၊ ၀ိညာဏ်သိ၊ ပညာသိ  ၁၅  Q&A＂ တရားတော် Dr. Soe Lwin (Mandalay) ရန်ကုန်ဓမ္မလမ်းစင်တာ ၂၅-၇-၂၀၂၆" },
      { id: "vRcuI5OcoCQ", title: "31＂သညာသိ၊ ၀ိညာဏ်သိ၊ ပညာသိ  ၁၆ ＂ တရားတော် Dr. Soe Lwin (Mandalay) ရန်ကုန်ဓမ္မလမ်းစင်တာ ၂၆-၇-၂၀၂၆" },
      { id: "HeVcpPvVMaw", title: "32＂သညာသိ၊ ၀ိညာဏ်သိ၊ ပညာသိ  ၁၆ Q&A＂ တရားတော် Dr. Soe Lwin (Mandalay) ရန်ကုန်ဓမ္မလမ်းစင်တာ ၂၆-၇-၂၀၂၆" },
      { id: "7KXe8daM4fw", title: "အာရုံနဲ့စိတ်#ဒေါက်တာစိုးလွင်(မန္တလေး)" },
      { id: "odfQgtWaURo", title: "\"အတွေးထောင်ချောက်\" တရားတော် Dr. Soe Lwin (Mandalay), Zoom Online ၂၈-၁၁-၂၀၂၆" },
      { id: "vFQN5xt3g8s", title: "\"ရန်မဖြစ်နဲ့ ဉာဏ်ဖြစ်ဖို့လိုတယ်\" တရားတော် Dr. Soe Lwin (Mandalay) Zoom Online ၁၀-၇-၂၀၂၆" },
      { id: "s9QJl3oM3MI", title: "\"ဘဝကို မဖြုန်းတီးပါနဲ့၊ ဉာဏ်အလင်း နိုးထပါ\" တရားတော် Dr. Soe Lwin (Mandalay) Zoom Online ၁၄-၇-၂၀၂၆" },
      { id: "zi_2eaukqh8", title: "01 \"ဓမ္မစကြာနှင့်ဘဝသစ္စာ အပိုင်း ၁\" Dr. Soe Lwin (Mandalay) နေပြည်တော်၊ ၂၉-၇-၂၀၂၆" },
      { id: "hdOisuxrQbw", title: "29 \"အဆန်လမ်း အပိုင်း ၁၅ - ပစ္စုပ္ပန်သာရှိပါသည်\" Dr. Soe Lwin မန္တလေးတကောင်းကျောင်းတိုက် ၁၃-၁၂-၂၀၂၆" },
      { id: "ATYmj7uRfJk", title: "02 \"အတွေးထောင်ချောက်\" Dr. Soe Lwin တော်ဝင်နန်းဟိုတယ်၊ မိတ္ထီလာမြို့၊ ၅-၈-၂၀၂၆" },
    ],
  },
  {
    person: "ဒေါ်ခင်လှတင်",
    videos: [
      { id: "pszEQdkHXUQ", title: "စိတ်ပိုင်း အပိုင်း ၁" },
      { id: "i86kaKEejIk", title: "ပကိဏ်းပိုင်း အပိုင်း ၃" },
      { id: "GFDq0OLS2s0", title: "ဝီထိမုတ္တပိုင်း အပိုင်း (၁၈)" },
      { id: "-PfAKR3M8Xg", title: "ဝီထိပိုင်း အပိုင်း (၂)" },
      { id: "CPQa9rWCy3c", title: "ဋီကာကျော် ဒုတိယဆင့် ဝီထိပိုင်း (၂၈-၁၀-၂)" },
      { id: "f5R_D7upeMU", title: "ပါရာယနဒေသနာသုတ် (၃၈-၃)" },
      { id: "ebiZ4V4Sgw8", title: "ပဋိစ္စသမုပ္ပါဒ်နှင့်ပဋ္ဌာန်း ဘာကွာသလဲ? ရွတ်ဖတ်ရုံသက်သက်မဟုတ်တဲ့အဘိဓမ္မာအနှစ်သာရ" },
      { id: "hp_dHk2cFFM", title: "အဘိဓမ္မာဂုဏ်ထူးဆောင် (ဋီကာကျော်) ပထမဆင့် ပကိဏ်းပိုင်းပို့ချချက် (၁၆-၆-၂)" },
      { id: "2hyj7Oisx_k", title: "ပကိဏ်းပိုင်း အပိုင်း (၆) - အဘိဓမ္မာ ပထမဆင့် ရိုးရိုး (တတိယပိုင်း)" },
      { id: "BBb-foB1-9U", title: "အဘိဓမ္မာဂုဏ်ထူးဆောင် (ဋီကာကျော်) ပထမဆင့် စိတ်တသိက်ပိုင်း(၁၈) ၏ အပိုင်း (၅)" },
      { id: "Wiyq-uMJGiU", title: "အဘိဓမ္မာဂုဏ်ထူးဆောင် (ဋီကာကျော်) ပထမဆင့် စိတ်ပိုင်း(၄၁) ၏ အပိုင်း (၄၀)" },
      { id: "1y9JzsyVrGY", title: "ဋီကာကျော်ဒုတိယဆင့် ၂၀၂၀|ဝီထိပိုင်း (၂၈- ၈ -၁)|ဓမ္မဗျူဟာဒေါ်ခင်လှတင်" },
      { id: "Gwog6oUyJqo", title: "အဘိဓမ္မာ(ရိုးရိုး)ပထမဆင့် - ပကိဏ်းပိုင်း ၂၀၁၈ - အနီးကပ်ပြန်လည်လေ့ကျင့်ခြင်း အမှတ်စဉ် (၂)" },
      { id: "yh9jv__0LVM", title: "အဘိဓမ္မာ(ရိုးရိုး)တတိယဆင့် - ၂၀၁၈ - အနီးကပ်ပြန်လည်လေ့ကျင့်ခြင်း အမှတ်စဉ် (၁၀)-သမုစ္စည်းပိုင်း (၄)" },
      { id: "d34u1StLfN0", title: "🙏 နံနက်တိုင်း ဖွင့်နာယူပူဇော်ပါ | ရတနသုတ်တော် ပါဠိမြန်မာပြန် | ဒေါ်ခင်လှတင် #ရတနသုတ်" },
      { id: "H36D3d8O95w", title: "အဘိဓမ္မာဂုဏ်ထူးဆောင် (ဋီကာကျော်) ပထမဆင့် စိတ်ပိုင်း(၄၁) ၏ အပိုင်း (၃၆)" },
      { id: "pwU-D187CpE", title: "အဘိဓမ္မာဂုဏ်ထူးဆောင် (ဋီကာကျော်) ပထမဆင့် စိတ်တသိက်ပိုင်း(၁၈) ၏ အပိုင်း (၉)" },
      { id: "6ePX0YX6YSY", title: "မေတ္တာသုတ် အနှစ်ချုပ်- (Revision) - ၂-၁| သုတဓမ္မဒီပလိုမာ (Level-1) | ဆရာမကြီးဒေါ်ခင်လှတင်" },
      { id: "gRvILpLC7dA", title: "စိတ်၏အညစ်အကြေးများကို ဖယ်ရှားခြင်း Revision အပိုင်း(၂) သုတဓမ္မဒီပလိုမာ level 1 ဓမ္မဗျူဟာဒေါ်ခင်လှတင်" },
      { id: "T1GP3JC05Ak", title: "အခြေခံ ပဋ္ဌာန်းကျင့်စဉ်သင်တန်း (ပ) (၃၀.၃.၂၀၁၈) - ဆရာမကြီး ဒေါ်ခင်လှတင်" },
      { id: "xYvYsFHNXn4", title: "အဘိဓမ္မာဂုဏ်ထူးဆောင် (ဋီကာကျော်) ပထမဆင့် စိတ်တသိက်ပိုင်း(၁၈) ၏ အပိုင်း (၁၈)" },
      { id: "MBIbonDMsFw", title: "အဘိဓမ္မာဂုဏ်ထူးဆောင် (ဋီကာကျော်) ပထမဆင့် စိတ်ပိုင်း(၄၁) ၏ အပိုင်း (၃၇)" },
      { id: "-ApiLuCNuGs", title: "စိတ်၏ထွက်ပေါက်များ သင်တန်းအမှတ်စဥ် ၁ သုတဓမ္မဒီပလိုမာ level 3 ဓမ္မဗျူဟာဒေါ်ခင်လှတင်" },
      { id: "WaWE2y88UAs", title: "မြတ်ဗုဒ္ဓဒေသနာနှင့် ယနေ့ကမ္ဘာ (၅-၂) | သုတဓမ္မ ဒီပလိုမာ Level-1 - ဆရာမကြီး ဒေါ်ခင်လှတင်" },
      { id: "AC_JEjnoRmY", title: "ပါရာယနဒေသနာသုတ် (၃၈-၁၃)| ဓမ္မဗျူဟာ ဒေါ်ခင်လှတင် | Suta Dhamma Diploma Level 2" },
      { id: "hPMcr5MDZs0", title: "ဋီကာကျော်ဒုတိယဆင့် ၂၀၂၀|ဝီထိပိုင်း (၂၈- ၁၀ -၁)|ဓမ္မဗျူဟာဒေါ်ခင်လှတင်" },
      { id: "mktzKJP4ePo", title: "ဋီကာကျော် ဒုတိယဆင့် ၂၀၂၀|ဝီထိပိုင်း (၂၈-၁၁-၂)|ဓမ္မဗျူဟာဒေါ်ခင်လှတင်" },
      { id: "cHl0lnB9pso", title: "နမောတဿ ဘုရားရှိခိုး အဓိပ္ပါယ် ဓမ္မဗျူဟာဒေါ်ခင်လှတင်" },
      { id: "y-JiP0RWSTM", title: "၁၁၀။ မာန_အဘိဓမ္မာဂုဏ်ထူးဆောင် (ဋီကာကျော်) ပထမဆင့် ဒေါ်ခင်လှတင်" },
      { id: "uzOSBsbRyW0", title: "ဓမ္မစကြာ (ဓမ္မစက္ကပဝတ္တနသုတ်တော်) သင်တန်း အပိုင်း ၁ ဓမ္မဗျူဟာဒေါ်ခင်လှတင်" },
      { id: "cu0eq__Sgok", title: "\"စိတ်ပိုင်း - အပိုင်း ၁\" အဘိဓမ္မာ (ရိုးရိုး) ပထမဆင့် - ဓမ္မဗျူဟာ ဒေါ်ခင်လှတင်" },
      { id: "zqUVvsp6wMQ", title: "ဓမ္မစကြာ (ဓမ္မစက္ကပဝတ္တနသုတ်တော်) သင်တန်း အပိုင်း ၂ ဓမ္မဗျူဟာဒေါ်ခင်လှတင်" },
      { id: "-IxiSW8PJrI", title: "\"စိတ်ပိုင်း - အပိုင်း ၇\" အဘိဓမ္မာ (ရိုးရိုး) ပထမဆင့် - ဓမ္မဗျူဟာ ဒေါ်ခင်လှတင်" },
    ],
  },
  {
    person: "ဦးဆန်းလွင်",
    videos: [
      { id: "EHXJyMVR7Tc", title: "ပဋိစ္စသမုပ္ပါဒ်မှာ ဒိဋ္ဌိဖြတ်နည်း" },
      { id: "u0SKAHmYkyg", title: "အလွတ်သင်အခြေပြု ဝိပဿနာသင်တန်း (၁) တရားတော် - ဆရာတော်အရှင်အာဒိစ္စရံသီ ဦးဆန်းလွင်" },
      { id: "Hdf5TkDAMY4", title: "ဦးဆန်းလွင် (အရှင်အာဒိစ္စရံသီ) နှင့်ဦးဇောတိက (မဟာမြိုင်တောရ) တရားအမေးအဖြေ" },
      { id: "n6yu4ZCNIm4", title: "🌼 အလွတ်သင် အခြေပြု ဝိပဿနာ သင်တန်း🌼 ၄     🌎 အရှင် အာဒိစ္စ ရံသီ ( ဦးဆန်းလွင် )🌎" },
      { id: "VcJEWpMW7hs", title: "🌼 အလွတ်သင် အခြေပြု ဝိပဿနာ သင်တန်း 🌼 ၆       🌍 အရှင် အာဒိစ္စ ရံသီ ( ဦးဆန်းလွင် ) 🌍" },
      { id: "NUj-7gc2MMs", title: "ဝိပဿနာ အားထုတ်လိုသူများအတွက် အခြေပြုဝိပဿနာသင်တန်း (အပိုင်း - ၂) | ဦးဆန်းလွင် (အရှင်အာဒိစ္စရံသီ)" },
      { id: "XT7kLsn7k8c", title: "အရှင်အာဒိစ္စ (ဦးဆန်းလွင်)" },
    ],
  },
  {
    person: "ဦးဆန်းလင်း (ဆည်မြောင်း)",
    videos: [
      { id: "Z82NFdjlpjY", title: "နိဗ္ဗာန်ဟာ အဇ္ဈတ္တလား ဗဟိဒ္ဓလား" },
      { id: "Q-cy6kMIMLU", title: "ငါးပါးသီလမှာ ဘယ်ဟာအပြစ်ကြီးဆုံးလဲ" },
      { id: "kanTq8EsSZM", title: "ကာမေသုမိစ္ဆာစာရာ (ငါးပါးသီလ)" },
      { id: "hcCIuEhm3pQ", title: "ပါဠိတော်နဲ့ပတ်သက်ပြီး အစွန်းနှစ်ပါး ပါဠိကိုအထင်ကြီးလွန်းခြင်းရယ် ပါဠိကိုအထင်သေးလွန်းခြင်းရယ်" },
      { id: "fcp9B8xjNvE", title: "ဝိသုဒ္ဓိမဂ်သည်သီလကိုဦးစားပေးထားသည်ဟုထင်ပါသည် ဆရာရောဘယ်လိုမြင်ပါသလဲ ကျမ်းပြုဆရာသည်ပုထုစဉ်လားရဟန္တာလား" },
      { id: "dtwxrlJLbQ4", title: "ဘုရားရှင်၏နောက်ဆုံးသာသနာနှင့် ဓာတ်တော်များပါအပြီးကွယ်ချိန်" },
      { id: "qIoVI2HGYTM", title: "ရေဆွမ်းဆရာတော်ပြောကြားချက်အရ သဲအင်းဂူဆရာတော်ဟာ ရဟန္တာမဟုတ်သလို၊ စာပေအရ ဘုရားငယ်ပ‌ေစ္စကဗုဒ္ဓါမဟုတ်ပါ" },
      { id: "vhJah1c9q88", title: "ပရိယတ္တိမပါတဲ့ အဟောဟာ အင်မတန် အန္တရာယ်ကြီးပါတယ်။ လူသည် အရိယာဖြစ်တောင် သံဃာစာရင်း မဝင်တာသိစေဖို့..." },
      { id: "CPWwaIWG9S4", title: "ပညာဝိမုတ္တိ ဦးမောင်မောင်ရဲ့ နိဗ္ဗာန်ဝါဒနဲ့ တရားရနိုင်မရနိုင် ရှင်ရာဟုလာနှင့် နှိုင်းချိန်ရန်" },
      { id: "aH4Qww7ICPc", title: "သံဃာသုံးမျိုးနှင့်အကျင့်လေးချက်" },
      { id: "jGy9rij_VGk", title: "ရှင်လောင်းလှည့်ယဉ်ကျေးမှုနဲ့ အရက်မပါမဖြစ်တဲ့ယနေ့ခေတ်အလှူ" },
      { id: "TWatspu4MnE", title: "မြန်မာပြည်မှာကမိဘတွေရဲ့ဂုဏ်ကျေးဇူးကိုသာဟောပြောကြပေမဲ့ သားသမီးကိုစွန့်ပစ်တဲ့မကောင်းတဲ့မိဘတွေကို" },
    ],
  },
  {
    person: "မိုးကုတ်ဆရာတော်ကြီး",
    videos: [
      { id: "mY3bFUB_Pv0", title: "ဖြစ်ပျက်နှင့်မဂ်မှာ ကိလေသာကြားမခိုပါစေနဲ့ (၁၅-၂-၁၉၆၀)" },
      { id: "3OTAv-3p_UU", title: "ဒုက္ခခြောက်မျိုး တရားတော်" },
      { id: "EUqfjZK0fvk", title: "သစ္စာသိမှ နိဗ္ဗာန်ရှိသည် — ကြားစိတ်ကို ဉာဏ်နဲ့သိရင် ဝဋ်ပြတ်ပြီ | မိုးကုတ်ဆရာတော်ဘုရားကြီး တရားတော်" },
      { id: "P7Z6OkadKTw", title: "သဿတနှင့် ဥစ္ဆေဒဒိဋ္ဌိရှိသူတို့၏ သဘောအလေ့အကျင့် - တရားတော် - မိုးကုတ်ဆရာတော်ဘုရားကြီး" },
      { id: "M7W3_QCrW7M", title: "တဏှာမာနချုပ် ဒိဋ္ဌိဖြုတ်ရေး တရားတော် - မိုးကုတ်ဆရာတော်ဘုရားကြီး" },
      { id: "Ahc78N6Hiuk", title: "၀ိပဿနာဉာဏ်နှင့် မဂ်ဉာဏ် ခွဲခြားသိရှိကြရန် - တရားတော် - မိုးကုတ်ဆရာတော်ဘုရားကြီး" },
      { id: "Q2PbgJ7jNf8", title: "ကတိတို့၏ချုပ်ငြိမ်းရာသိမ်းရာ နိဗ္ဗာန်သို့ထွက်ကြရန် - တရားတော် - မိုးကုတ်ဆရာတော်ဘုရားကြီး" },
      { id: "uT4gaRoYozM", title: "လောကသုံးပါးလွတ်ရာ နိဗ္ဗာန် တရားတော် - မိုးကုတ်ဆရာတော်ဘုရားကြီး" },
      { id: "EXSMZk5SjNQ", title: "ခန္ဓာငါးပါး ပေါ်ရာရှုတာ ဝိပဿနာပဲ · မိုးကုတ်ဆရာတော်ကြီး" },
      { id: "XpP-Im6oOpI", title: "ဝေဒနာပြင်းထန်နေချိန် ဖြစ်ပျက်ကို ဘယ်လို ရှုမှတ်ကြမလဲ? (မိုးကုတ်ဆရာတော်ဘုရားကြီး)" },
      { id: "gk3PFduTJes", title: "သစ္စာသိဖို့ အရေးကြီးပုံ - တရားတော် - မိုးကုတ်ဆရာတော်ဘုရားကြီး" },
      { id: "EOuUf3wSbiM", title: "ပဋိစ္စသမုပ္ပါဒ် စက်လည်ပုံကို နားလည်ရင် သံသရာလည်ပုံကို သိပြီ | မိုးကုတ်ဆရာတော်ကြီး" },
      { id: "5R1Wcgefyrw", title: "ဒိဋ္ဌိနှင့် ၀ိစိကိစ္ဆာသတ်နည်း တရားတော် - မိုးကုတ်ဆရာတော်ဘုရားကြီး" },
      { id: "kWAQia_oMCE", title: "ဒိဋ္ဌိစင်မှ နိဗ္ဗာန်မြင်နိုင်မည် တရားတော် - မိုးကုတ်ဆရာတော်ဘုရားကြီး" },
      { id: "l_vSPinWxpk", title: "နှလုံးသွင်းမှန်မှု အလုပ်ပေးတရားတော်" },
      { id: "PFOzR3uRttQ", title: "အသိလိုက်ရန် တရားတော် (၁-၁-၁၉၆၀) - မိုးကုတ်ဆရာတော်ဘုရားကြီး" },
      { id: "qhvtUblg7e0", title: "တရားရှုမှတ်တဲ့အခါ ခန္ဓာခေါ်ရာကို ဉာဏ်က ဘယ်လိုလိုက်ရမလဲ? (မိုးကုတ်ဆရာတော်)" },
      { id: "MXuKGXyNYW4", title: "သစ္စာနှစ်ပါး တရားတော် | မိုးကုတ်ဆရာတော်ဘုရားကြီး" },
      { id: "mX6ex35V6_w", title: "သောတာပန်အမြန်ဖြစ်ချင်ရင် ဒိဋ္ဌိ,ဝိစိကိစ္ဆာအရင်ဖြုတ်ပါ ✍️ရဟန္တာ ကျော်ကြား၊ မိုးကုတ်ဆရာတော်ဘုရား" },
      { id: "9jCGZxWdbNk", title: "သဒ္ဓါတရားဖြင့် သောတာပန်တည်တဲ့တရား (First Stream Winner through Faith Dharma_ Saddha) Mogok Sayadaw" },
      { id: "uSO9s1SBj3E", title: "နွားသတ်သမားနဲ့ ဘုံဘဝတောင့်တဲ့ အလှူရှင်ကြီး အကျိုးပေးဘာထူးသလဲ ဤတရားနာပါ မိုးကုတ်ဆရာတော်" },
      { id: "itp45osKppI", title: "အနိစ္စနှင့် အနိစ္စလက္ခဏာ အလုပ်ပေးတရား - မိုးကုတ်ဆရာတော်ဘုရားကြီး ဦးဝိမလ" },
      { id: "d2rdrc2nVn4", title: "ဝိပဿနာ အစပြုသူများအတွက် မှန်ကန်သော တရားထိုင်နည်း (မိုးကုတ်အလုပ်ပေး)" },
      { id: "D6pwOauWpPE", title: "တရားနားနိုင်ပါစေ,သိကြပါစေ,ကျင့်နိုင်ကြပါစေ(မိထွေးတော်ဂေါတမီကျွတ်တမ်းဝင်ပုံ) မိုးကုတ်ဆရာတော်ကြီး" },
      { id: "nGd9WJ9MZ2E", title: "ဝဋ်ကြွေးကို ခန္ဓာနဲ့ဆပ်ရင်ပြန်ရက်မရှိလို့ ဉာဏ်နဲ့ဆပ်ကြပါ(အလောင်းသိမ်းတရား)မိုးကုတ်ဆရာတော်ဘုရား" },
      { id: "zSnYKEzqYyE", title: "ခြေတစ်လှမ်းကုဋေ တစ်သန်းတန်တဲ့ တရားရှာကိုယ်မှာတွေ့ ✍️ရဟန္တာ ကျော်ကြား၊ မိုးကုတ်ဆရာတော်ဘုရား" },
      { id: "ANA-g8nGktA", title: "တရားနာကြတာဘယ်အကျိုးငှါပါလိမ့်,ဒုက္ခခတ်သိမ်း ကင်းညိမ်းဖို့ပါ မိုးကုတ်ဆရာတော်ဘုရား" },
      { id: "h6-2AqwV94M", title: "မိုးကုတ်ဆရာတော်ကြီး ဟောကြားထားသည့် အစိုးမရသည့် မြင်စိတ်ကို ရှုမှတ်အားထုတ်နည်း တရားတော်" },
      { id: "RBu1SFxEUs4", title: "\"ပထမမဂ် (သောတာပန်)အမြန်တည်ချင်ရင် စိတ်ကိုအထူးရှုပါ\"ကျေးဇူးတော်ရှင် အဂ္ဂမဟာပဏ္ဍိတ မိုးကုတ်ဆရာတော်ကြီး" },
      { id: "U3ke0zzTOQM", title: "နောက်ဆုံးဘဝထားပြီး ကျင့်ပါတရားတော် မိုးကုတ်ဆရာတော်ကြီး" },
      { id: "aQFYM5f9oFs", title: "ခန္ဓာငါးပါးပေါ်ရာရှုတာ ဝိပဿနာပဲ တရားတော်(မိုးကုတ်ဆရာတော်ဘုရားကြီး)" },
      { id: "zeUCKY9mZ9k", title: "တရားထိုင်ရာမှာ အာရုံများပြီး စိတ်မငြိမ်သူတွေအတွက် မိုးကုတ်ဆရာတော်ကြီး၏ ဝိပဿနာအလုပ်ပေးတရားတော်" },
      { id: "RaV036h0dLk", title: "မိုးကုတ်ဆရာတော်ကြီး ဟောကြားထားသည့် ညဘက် အိပ်ကာနီး မဂ္ဂင်တရားတရားအားထုတ်နည်း" },
      { id: "iisBFSM_y-Y", title: "ဝိပဿနာဆိုတာ ဘာကိုရှုရတာလဲ? ခန္ဓာငါးပါး ပေါ်ရာရှုမှ ဝိပဿနာဖြစ်တယ် | မိုးကုတ်ဆရာတော်ကြီး" },
    ],
  },
  {
    person: "သစ္စာရွှေစည်ဆရာတော်",
    videos: [
      { id: "fAyOdeCN03Y", title: "သူလည်းဧည့်သည် ကိုယ်လည်းဧည့်သည်" },
      { id: "aIm2eIbzZmE", title: "ကိုယ်ချစ်ရသူတွေနဲ့ခွဲခွာရချိန်မှာပူပင်သောကမလောင်ကျွမ်းအောင်ဘယ်လို ဖြတ်ကျော်မလဲ - သစ္စာရွှေစည်ဆရာတော်" },
      { id: "8MDI6ZHiotU", title: "မလိုချင်တာတွေလည်းရမယ် မဆုံချင်တဲ့သူတွေနဲ့လည်းကြုံရမယ် လက်ခံတတ်တဲ့စိတ်ကိုမွေးပါ - သစ္စာရွှေစည်ဆရာတော်" },
      { id: "_vUpGVJzIJE", title: "အဆိပ်ပြင်းမြွေကြီး ၄ ကောင်မဖောက်ပြန်ခင် လွတ်အောင်ပြေးပါ" },
      { id: "ToH3yr3J9aI", title: "မလွဲမသွေ ရင်ဆိုင်ရမည့် အို၊ နာ၊ သေ တရားနှင့် ရုပ်နာမ်သဘာဝ - သစ္စာရွှေစည်ဆရာတော်" },
      { id: "kwKxVS7RbPs", title: "သစ္စာရွှေစည်ဆရာတော်ဟောကြားတော်မူသော \"မသေခင် ရှာရမဲ့အရာ\" တရားတော်" },
      { id: "69wDWU7637k", title: "သူလည်း ဧည့်သည် ကိုယ်လည်း ဧည့်သည်ပါပဲ | အချိန်တန်ရင် အားလုံးပြန်ကြရမှာပါ #သစ္စာရွှေစည်ဆရာတော်တရားတော်" },
      { id: "2QADNOG2Fwo", title: "လူတိုင်းမရနိုင်တဲ့ တရားဆယ်မျိုး ကိုယ့်အလှည့်ရောက်ချိန်မှာ လက်မလွတ်စေဖို့ နာယူပါ" },
      { id: "YS5iro6kSkk", title: "တစ်ယောက်ထဲ တိတ်ဆိတ်တဲ့အချိန် ဒီတရားကိုနာယူပါ - သစ္စာရွှေစည်ဆရာတော် အရှင်ဥတ္တမ" },
      { id: "KxQVRtHqPp4", title: "ချမ်းသာခြင်း အကြောင်း ၁၂ ပါး တရားတော် - သစ္စာရွှေစည်ဆရာတော် အရှင်ဥတ္တမ #ဓမ္မဒါနရောင်ခြည်" },
      { id: "UfT0DraxYhw", title: "သေခြင်းတဖက်သို့  ကျော်လွှားခြင်း - သစ္စာရွှေစည်ဆရာတော်အရှင်ဥတ္တမ" },
      { id: "6PtbPVYbxfE", title: "နှစ်နှစ်ခြိုက်ခြိုက် အိပ်ပျော်စေမည့် အရမ်းကောင်းတဲ့တရားတော် - သစ္စာရွှေစည်ဆရာတော်ဦးဥတ္တမ" },
      { id: "sLhNMa0t4W0", title: "အပြစ်ကိုပဲ မြင်နေရင် ဒေါသတွေ များလာမယ် .. မေတ္တာစိတ် ပွားများအောင် နေထိုင်နည်း - သစ္စာရွှေစည်ဆရာတော်" },
      { id: "xyz3dXRALes", title: "ဖြစ်ခဲ့တာတွေမေ့ပစ်လ်ုက်ပါတရားတော်-သစ္စာရွှေစည်ဆရာတော်ဦးဥတ္တမ" },
      { id: "Gve0U7EKM-0", title: "ပညာရှိသူနဲ့ ပညာမရှိသူ ကွာခြားချက် သစ္စာရွှေစည်ဆရာတော် ဦးဥတ္တမ (တရားတော်အနှစ်ချုပ်)" },
      { id: "yyqL3Mw0DfU", title: "နေ့စဉ်ဘဝမှာ သတိကပ်ပြီး ဒုက္ခတွေ ဘယ်လိုလျော့ပါးစေမလဲ| \"သတိ၏စွမ်းရည်\" - သစ္စာရွှေစည် ဦးဥတ္တမ #တရားတော်" },
      { id: "pvQy5hpOMUg", title: "မနက်အိပ်ရာနိုးတိုင်းဒီတရားကို(၅)ပါးကို နှလုံးသွင်းပါ-သစ္စာရွှေစည်ဆရာတော်ဦးဥတ္တမ" },
      { id: "YKftme1zzS0", title: "ပြိုလဲပျက်စီးချိန်မှာခံနိုင်ရည်ရှိဖို့နာယူပါ-သစ္စာရွှေစည်ဆရာတော်ဦးဥတ္တမ" },
      { id: "O_9_1VJI4-s", title: "\"နေ့စဉ်မေတ္တာပို့သူနှင့် မေတ္တာမပို့သူအကျိုးပေးကွာခြားပုံ\"  - သစ္စာရွှေစည်ဆရာတော် ဦးဥတ္တမ" },
      { id: "_GsI_X6DboI", title: "အပြစ်ကိုပဲ မြင်နေရင် ဒေါသတွေ များလာမယ် | မေတ္တာစိတ်လေး မပျောက်ပါစေနဲ့ | သစ္စာရွှေစည်ဆရာတော် တရားတော်" },
      { id: "HJQzGWo32Iw", title: "မြင်တိုင်း သိတိုင်း မပြောပါနဲ့ | စကားတို့၏အစွမ်း တရားတော် အပြည့်အစုံ |သစ္စာရွှေစည်ဆရာတော် အရှင်ဥတ္တမ" },
      { id: "nh5IVeZl3XU", title: "လိုလို့သုံးပြီး မလိုလို့မုန်းလည်း အပြုံးမပျက်နေပါ  #သစ္စာရွှေစည်ဆရာတော် #တရားတော်များ2026" },
      { id: "UWRoDcmRWJA", title: "အသက်ကို စိတ်ချမထားနဲ့ တရားတော် - သစ္စာရွှေစည်ဆရာတော်အရှင်ဥတ္တမ" },
      { id: "RQUcNMV3Sp8", title: "သစ္စာရွှေစည်ဆရာတော် တရားတော်များ စိတ်ကိုပြုပြင်ပါ ကံက လိုက်ပြင်လိမ့်မယ် တရားတော်" },
      { id: "pRXAiv6NOt8", title: "သစ္စာရွှေစည်ဆရာတော် တရားတော်များ ခန္ဓာကပေးတဲ့ ရောဂါတွေဖြစ်လာရင် ဒီတရားကို နှလုံးသွင်းပါ တရားတော်" },
      { id: "j7Yj-fgAwqo", title: "သူ့အကြောင်း ကိုယ့်အကြောင်း တရားတော် - သစ္စာရွှေစည်ဆရာတော်" },
      { id: "Q66pJAJG1e0", title: "သစ္စာရွှေစည်ဆရာတော် တရားတော်များ ရုပ်နာမ် တစ်ခုချင်း မြင်အောင်ရှုလျှင် သေရမှာမကြောက်တော့ဘူး တရားတော်" },
      { id: "YvDMPDmIcCc", title: "(သစ္စာရွှေစည်ဆရာတော်)မနက်မိုးလင်အိပ်ရာနိုးရင် နှလုံးသွင်းနာယူကြည့်ပါ🙏🙏" },
      { id: "63yJabu99Gs", title: "သစ္စာရွှေစည်ဆရာတော် တရားတော် - ဒုက္ခသစ္စာ တရားတော်" },
      { id: "MhkJ70VjyMY", title: "သစ္စာရွှေစည်ဆရာတော် တရားတော်များ သူ့စိတ်ကို ပြင်လို့မရရင် ကိုယ့်စိတ်ကို ပြင်လိုက်ပါ တရားတော်" },
    ],
  },
  {
    person: "မဟာစည်ဆရာတော်",
    videos: [
      { id: "aLhirU-3XaE", title: "ဆရာတော်ကြီး တရားပြဖို့ ဘာကြောင့် ဆုံးဖြတ်ခဲ့သလဲ? မဟာစည်ဆရာတော် ရှားပါး ဩဝါဒ ၁၉၇၈" },
      { id: "5Fpchl4pvL8", title: "ဖောင်းတယ် ပိန်တယ် ဘယ်လို ရှုမှတ်မလဲ - မဟာစည်ဆရာတော် တရားတော် အစအဆုံး" },
      { id: "qZ5V5PBFqHc", title: "ဝိပဿနာ အလုပ်ပေး တရား (ဒုတိယပိုင်း) - မဟာစည်ဆရာတော်ဘုရားကြီး" },
      { id: "b-Yh6knYPSw", title: "မနက်ခင်းတိုင်း ဖွင့်ရန် ဘုရားရှိခိုး ဂုဏ်တော်များ (၃ ခေါက်) | မဟာစည်ဆရာတော်ကြီး" },
      { id: "RBFjYQhiXeM", title: "အဘိဓမ္မာအခါတော်နေ့ တရားတော် - မဟာစည်ဆရာတော်ဘုရားကြီး ဦးသောဘန" },
      { id: "GYO0B_rWCe0", title: "သစ္စာလေးပါးတရားတော် သတိပဋ္ဌာနသုတ္တံ(၈/၈) - မဟာစည်ဆရာတော်ဘုရားကြီး" },
      { id: "mIlpF8HFOBQ", title: "အဘိဓမ္မာတရားတော်ကြီး (၀၇/၂၀) - မဟာစည်ဆရာတော်ဘုရားကြီး" },
      { id: "3UBZAeO16VQ", title: "ဝိပဿနာ အလုပ်ပေးတရားနှင့် ဝိပဿနာ လုပ်ငန်းစဉ်တရား - မဟာစည်ဆရာတော်ဘုရားကြီး" },
      { id: "GJSzLX7rudc", title: "ညောင်းတာ နာတာကို ဘယ်လို ရှုမှတ်မလဲ - မဟာစည်ဆရာတော် ဝိပဿနာ တရားတော် အပိုင်း ၁" },
      { id: "IzysXICwJXw", title: "ဝိပဿနာအလုပ်ပေးတရားတော် (၃၀မိနစ်) - မဟာစည်ဆရာတော်ဘုရားကြီး" },
      { id: "z9aGwi5pTys", title: "935. 13. #အဘိဓမ္မာတရားတော်ကြီး (၁၃/၂၀) (၁၃၃၇-ခုနှစ်) (သီတင်းကျွတ်လပြည့်) - မဟာစည်ဆရာတော်ဘုရားကြီး" },
      { id: "CGJ4lZQY-As", title: "934. 12. #အဘိဓမ္မာတရားတော်ကြီး (၁၂/၂၀) (၁၃၃၇-ခုနှစ်) - မဟာစည်ဆရာတော်ဘုရားကြီး" },
      { id: "DPfMaoB2zNE", title: "🙏မဟာစည်ဆရာတော်ဘုရားကြီး(ဦးသောဘနမဟာသာရ)နေ့စဉ်ရှိခိုးနည်း ဂုဏ်တော်ဘုရားရှိခိုး တရားရှိခိုးသံဃာရှိခိုး🙏" },
      { id: "Goi6wR7usB0", title: "111. ဝိပဿနာဆိုတာ ဘာလဲ တရားတော် - မဟာစည်ဆရာတော်ဘုရားကြီး" },
      { id: "uccq7DvoqZE", title: "🙏 မဟာစည်ဆရာတော်ဘုရားကြီး တရားတော်|ဘေးအန္တရာယ်ကင်း လာဘ်ပိတ်ဆို့မှုများပွင့်စေမည် | မနက်တိုင်းနာယူပါ🙏" },
      { id: "CBagm76hmb8", title: "501. သစ္စာလေးပါးတရားတော် သတိပဋ္ဌာနသုတ္တံ(၆/၈) - မဟာစည်ဆရာတော်ဘုရားကြီး" },
      { id: "EhAjtZ89hgE", title: "496. သစ္စာလေးပါးတရားတော် သတိပဋ္ဌာနသုတ္တံ (၁/၈) - မဟာစည်ဆရာတော်ဘုရားကြီး" },
      { id: "BLbgOUywGRo", title: "ဝိပဿနာ အခြေခံတရားတော် အပိုင်း (၁) - မဟာစည်ဆရာတော် ဘုရားကြီး" },
      { id: "EXDhdcrhwFk", title: "927. 05. #အဘိဓမ္မာတရားတော်ကြီး (ဝ၅/၂၀) (၁၃၃၆-ခုနှစ်) - မဟာစည်ဆရာတော်ဘုရားကြီး" },
      { id: "zy_M7VPo41M", title: "931. 09. #အဘိဓမ္မာတရားတော်ကြီး (ဝ၉/၂၀) (၁၃၃၇-ခုနှစ်) (တန်ခူးလပြည့်) - မဟာစည်ဆရာတော်ဘုရားကြီး" },
      { id: "jac8WEpJyFM", title: "044. ဝိပဿနာအခြေခံတရားတော် (၁/၆) - မဟာစည်ဆရာတော်ဘုရားကြီး" },
      { id: "o-vT6XOXSd0", title: "ဓမ္မာနုပဿနာ သတိပဋ္ဌာန် တရားတော် အပိုင်း(၁)  (မဟာစည်ဆရာတော်)" },
      { id: "bm-1jCiRCkI", title: "ဘဝနိဂုံးသေဆုံးတဲ့အခါမှာ ထိတ်လန့်မှုမဖြစ်အောင် ကြိုတင်ကြိုးစားအားထုတ်ပါ(မဟာစည်ဆရာတော်)" },
      { id: "fMV4tnkUUWQ", title: "မဟာစည်ဆရာတော်ဘုရားကြီး - ပဋိစသမုပ္ပါဒ် တရားတော် (၁/၂)" },
      { id: "UZeU-OjFznQ", title: "မဂ္ဂင်ရှစ်ပါးတရားတော်#မဟာစည်ဆရာတော် #တရားတော်များ 🙏🏻🙏🏻🙏🏻" },
      { id: "aqGnkA458Yk", title: "မဟာစည်ဆရာတော်ဘုရားကြီး - ဝိပဿနာ အခြေခံတရားတော် (၁/၆)" },
      { id: "voUGr7b_Y4c", title: "သုတ္တန်(သံယုတ္တနိကယ်) ၊ ဆဌသံဂါယနာတင် အမေးအဖြေ။ မဟာစည်ဆရာတော် နှင့် မင်းကွန်းဆရာတော် ။" },
      { id: "csGJ5tl2Cig", title: "061. မဟာစည်ဆရာတော်ဘုရားကြီး - ဝိပဿနာအလုပ်ပေး တရားတော် (၁နာရီ)" },
    ],
  },
  {
    person: "မဟာဂန္ဓာရုံဆရာတော် အရှင်ဇနကာဘိဝံသ",
    videos: [
      { id: "jhiWEI0RkW4", title: "ဓမ္မစကြာ ဝီရိယခန်း တရားတော် - မဟာဂန္ဓာရုံဆရာတော် အရှင်ဇနကာဘိဝံသ" },
      { id: "ZDzP_THQEvU", title: "ရဋ္ဌပါလသုတ္တန် တရားတော် - တောင်မြို့ မဟာဂန္ဓာရုံဆရာတော်အရှင်ဇနကာဘိဝံသ" },
      { id: "2X2_MY_WMBk", title: "အခြေပြု ပဋ္ဌာန်း တရားတော် အပိုင်း - ၆- မဟာဂန္ဓာရုံဆရာတော် အရှင်ဇနကာဘိဝံသ" },
      { id: "w_5LJ6m6rxk", title: "YABA အသင်းကြီးတွင်ဟောကြားသောတရားတော် အပိုင်း -၇ မဟာဂန္ဓာရုံဆရာတော်အရှင်ဇနကာဘိဝံသ" },
      { id: "GlcpcaAQ_Os", title: "အခြေပြု ပဋ္ဌာန်း တရားတော် အပိုင်း - ၁ - မဟာဂန္ဓာရုံဆရာတော် အရှင်ဇနကာဘိဝံသ" },
      { id: "wvWK2-9_1uw", title: "အမေးအဖြေ အပိုင်း - ၂ (နိဂုံးပိုင်း) - မဟာဂန္ဓာရုံဆရာတော် အရှင်ဇနကာဘိဝံသ" },
      { id: "7jy4vnUCciA", title: "တစ်သက်မှာ တစ်ကြိမ်တော့ မဖြစ်မနေနာယူသင့်သည့် ရဋ္ဌပါလသုတ္တန်တရားတော်မဟာဂန္ဓာရုံ ဆရာတော် အရှင်ဇနကာဘိဝံသ" },
      { id: "J3dW2jsDspw", title: "အနတ္တလက္ခဏသုတ် အပိုင်း − ၁ - မဟာဂန္ဓာရုံဆရာတော် အရှင်ဇနကာဘိဝံသ" },
      { id: "yO_o_us6PJE", title: "အခြေပြု ပဋ္ဌာန်း တရားတော် အပိုင်း - ၂ - မဟာဂန္ဓာရုံဆရာတော် အရှင်ဇနကာဘိဝံသ" },
      { id: "PnCqJ6YrWKA", title: "အခြေပြု ပဋ္ဌာန်း တရားတော် အပိုင်း - ၅- မဟာဂန္ဓာရုံဆရာတော် အရှင်ဇနကာဘိဝံသ" },
      { id: "OiJ91PprvII", title: "1227. အနတ္တလက္ခဏသုတ် တရားတော် - မဟာဂန္ဓာရုံဆရာတော်ဘုရားကြီး" },
      { id: "FBSSspGGTak", title: "ဓမ္မပါလဇာတ် တရားတော် - မဟာဂန္ဓာရုံဆရာတော်ဘုရားကြီး" },
      { id: "oxF4dLEnCG8", title: "မသူတော်နဲ့ပေါင်းရတဲ့ ပုဂ္ဂိုလ်က နည်းနည်းကလေးမဟုတ်ဘူး၊ အကုသိုလ် အကုန်လုံးဟာ မသူတော်ကြောင့် ဖြစ်နေတယ်" },
      { id: "rGyhG0A74kY", title: "အရှင်ဇနကာဘိဝံသ - ကိုယ်ကျင့်အဘိဓမ္မာ (ဧကဒဿမအခန်း၂ လေ့ကျင့်ဖွယ်ရာအမေးအဖြေများ)၊ တင်ဆက်သူ - နှင်းဆီ" },
      { id: "avLEHg7qzb8", title: "အနတ္တလက္ခဏာသုတ် အပိုင်း -၃ (၅ပိုင်း) တရားတော်- မဟာဂန္ဓာရုံဆရာတော်အရှင်ဇနကာဘိဝံသ" },
      { id: "JoeonXugGhc", title: "ဥပ္ပါတသန္တိကျမ်း - ပါဠိစာတန်းထိုး #မဟာဂန္ဓာရုံဆရာတော်အရှင်ဇနကာဘိဝံသ#dhammaparami#ဓမ္မပါရမီ" },
      { id: "WtCQgAAIO3Q", title: "'ဘဝ​နေ‌နည်း' တရားတော်| မဟာဂန္ဓာရုံဆရာတော်ဘုရားကြီး အရှင်ဇနကာဘိဝံသ" },
      { id: "5eHPHOxa34c", title: "ကိုယ့်ကိုကိုယ်သာ ချစ်ခင်ပါ - မဟာဂန္ဓာရုံဆရာတော် အရှင်ဇနကာဘိဝံသ" },
      { id: "z7KvvVAf0Ls", title: "မဟာဂန္ဓာရုံဆရာတော်ဘုရားကြီးရွတ်ဆိုသော(မဟာသမယသုတ်) တရားတော်" },
      { id: "MRnxxJM5ouA", title: "ပဋ္ဌါန်းပါဠိတော် - ကျေးဇူးတော်ရှင် မဟာဂန္ဓာရုံ ဆရာတော် အရှင်ဇနကာဘိဝံသ" },
      { id: "UwmsDLsRZdQ", title: "သူတော်ကောင်းလက္ခဏာ တရားတော် - မဟာဂန္ဓာရုံဆရာတော် အရှင်ဇနကာဘိဝံသ" },
      { id: "pFoqPU1mDR0", title: "\"ဘဝတခု၏ကံတရား\" | မဟာဂန္ဓာရုံဆရာ​တော် အရှင်ဇနကာဘိဝံသ" },
    ],
  },
  {
    person: "ဒေါက်တာနန္ဒမာလာဘိဝံသ",
    videos: [
      { id: "rS5moEY7QnI", title: "ပညာဝိမုတ္တ ရဟန္တာ | ပါမောက္ခချုပ်ဆရာတော် ဒေါက်တာနန္ဒမာလာဘိဝံသ" },
      { id: "xmjPCf6KYgc", title: "ဘာသာရေးထူးချွန်သူ အမျိုးသားများ (၂/၁၀) တရားတော် - ပါမောက္ခချုပ်ဆရာတော်ကြီး ဒေါက်တာနန္ဒမာလာဘိဝံသ" },
      { id: "IqPsHtbxmbA", title: "အစွမ်းတန်ခိုးများနှင့် သာသနာ | ဒေါက်တာ နန္ဒမာလာဘိဝံသ" },
      { id: "b01tFtRJDlQ", title: "စိတ်မဆိုးအောင်၊ ဒေါသမထွက်အောင် နေထိုင်နည်း" },
      { id: "CRfMMRq_1-U", title: "ပါချုပ်ဆရာတော်ဘုရားကြီး (လူကြီးရွေးပွဲ တရားတော်)" },
      { id: "NX6OA9QKLFc", title: "ဝိသာခါ၏ အဘိုးအဘွားများနှင့် သူတို့၏ အံ့ဖွယ်အစွမ်းတန်ခိုးများ" },
      { id: "6Gb-4Go3Y3E", title: "နှစ်သစ်ကူးတရားတော် 2027 🙏 | နှစ်သစ်မှာကျန်းမာချမ်းသာကြပါစေ| ပါချုပ်ဆရာတော် ဒေါက်တာနန္ဒမာလာဘိဝံသ" },
      { id: "zs-GwE9CZjI", title: "အတွေးတွေမနိုင်တော့တဲ့အခါ စိတ်ကို သတိနဲ့ ထိန်းသိမ်းနည်း | ပါချုပ်ဆရာတော် တရားတော်" },
      { id: "BsqLS1woy5U", title: "ဒိဌေဒိဌမတ္တံ ဝိပဿနာတရား | မြင်ရင် မြင်တဲ့အတိုင်း မှန်စွာရှုပွားခြင်း -( ဒေါက်တာ နန္ဒမာလာဘိဝံသ)" },
      { id: "ITC5UKb8zMk", title: "ဗုဒ္ဓဘာသာကို အသေးစိတ် ခွဲခြမ်းလေ့လာကြည့်ခြင်း ☸️ ပါချုပ်ဆရာတော်ကြီး 🙏 #ပါချုပ်ဆရာတော်ကြီး #တရားတော်" },
      { id: "rDh3yvSddkQ", title: "ပါချုပ်ဆရာတော် ဒေါက်တာနန္ဒမာလာဘိဝံသ ဟောကြားတော်မူသော \"လိုချင်နေသမျှ ဘဝမဆုံးနိုင်\" တရားတော်" },
      { id: "aWKEI9JWocE", title: "ငွေလည်း မကယ်နိုင်၊ လူလည်း မကယ်နိုင်တဲ့အချိန် ဘာကို ဆုပ်ကိုင်ထားရမလဲ | ပါချုပ်ဆရာတော် တရားတော်တို" },
      { id: "soVTJfCWylw", title: "ပါချုပ်ဆရာတော် - ဝိပဿနာရှုပွား ဓာတ် (၁၈) ပါး တရားတော် အပိုင်း (၄)" },
      { id: "59zcsJIlXMs", title: "စိတ်ထဲမှာ အမြဲပူလောင်နေရတာ ဘာကြောင့်လဲ? | ပါချုပ်ဆရာတော် (၁၅ မိနစ် တရားတော်)" },
      { id: "A3NbNTxFzNE", title: "ဘယ်လိုလူတွေ ဆုတ်ယုတ် ပျက်စီးကြသလဲ? | ပါချုပ်ဆရာတော် (၁၅ မိနစ် တရားတော်)" },
      { id: "3zprB1cZwvI", title: "စကားကြောင့်ဝဋ်မလိုက်စေဖို့ ကိုယ်နဲ့မဆိုင်ရင် ဝင်မပြောပါနဲ့#ပါချုပ်ဆရာတော်ဒေါက်တာနန္ဒမာလာဘိဝံသ" },
      { id: "CuXFEWF9ZBI", title: "နှစ်သစ်မှာမကောင်းတဲ့ကံဆိုးတွေမပါစေဖို့-ပါချုပ်ဆရာတော်အရှင်နန္ဒမာလာဘိဝံသ" },
      { id: "hnWoX9QXCz0", title: "သိ၊ ပယ်၊ ဆိုက်ပွား- ပရိညာ(၃)ပါး ဝိပဿနာရှုနည်း ( ဒေါက်တာ နန္ဒမာလာဘိဝံသ)" },
      { id: "IyWLdMCIVms", title: "သာမညလက္ခဏာ ( အနိစ္စ၊ ဒုက္ခ၊ အနတ္တ ) ထင်ရှားအောင် ရှုမှတ်ခြင်း I ဒေါက်တာ နန္ဒမာလာဘိဝံသ" },
      { id: "PLy4PzZYkAU", title: "ပါချုပ်ဆရာတော် ဘဒ္ဒန္တဒေါက်တာနန္ဒမာလာဘိဝံသ ဟောကြားသော ကမ္မဋ္ဌာန်းဆရာ တရားတော်" },
      { id: "cSWtpsxh_uU", title: "သည်းခံခြင်းနှင့် ကိုယ်ကျင့်တရားကောင်းမွန်ခြင်း (တရားတော်) * ပါမောက္ခချုပ်ဆရာတော် အရှင်နန္ဒမာလာဘိဝံသ" },
      { id: "ac4oBxAiilU", title: "ဘုရား ရဟန္တာ အရိယာပုဂ္ဂိုလ်ကြီးများ ရှုပွားတဲ့ဘာဝနာ (ဝိပဿနာရှုနည်း) I ဒေါက်တာ နန္ဒမာလာဘိဝံသ" },
      { id: "o8tdY4wWqKQ", title: "ဘုရားတရားမြဲသူဟာ ကံမြင့်ပြီး အမြဲတစ်လှမ်းသာတယ်#ပါချုပ်ဆရာတော်ဒေါက်တာနန္ဒမာလာဘိဝံသ" },
      { id: "XRrd6C-Ekt0", title: "မဟာသမယသုတ်(၆)သုတ် အနှစ်ချုပ်  တရားတော်- အပိုင်း ၇ #ပါမောက္ခချုပ်ဆရာတော်ဒေါက်တာနန္ဒမာလာဘိဝံသ" },
      { id: "DdiKQWs4seY", title: "မေတ္တာဖြင့် စိတ်နှလုံးငြိမ်းချမ်းအောင် နေထိုင်နည်းတရားတော်- ပါချုပ်ဆရာတော် ဒေါက်တာအရှင်နန္ဒမာလာဘိဝံသ" },
      { id: "KnIgMmkB98g", title: "ဒေါက်တာနန္ဒမာလာဘိဝံသ၏တရားတော်" },
      { id: "pr81Dgt8p6s", title: "ခန္ဓာ(၅)ပါး ဝိပဿနာရှုမှတ်နည်း တရားတော် ( ဒေါက်တာ နန္ဒမာလာဘိဝံသ - ပါချုပ်ဆရာတော် )" },
      { id: "WFSn6k4wGrg", title: "ပါချုပ်ဆရာတော်ဘုရားကြီး ဒေါက်တာနန္ဒမာလာဘိဝံသ ဟောကြားတဲ့ ငရဲပြည်ကယမမင်းကြီးရဲ့ ဘ၀ဇာတ်ကြောင်းတရားတော်" },
      { id: "vS5P8Fi71wI", title: "သစ္စာ (၄)ပါး  ဝိပဿနာရှုပွားနည်း တရားတော် ပါမောက္ခချုပ်ဆရာတော် ဒေါက်တာနန္ဒမာလာဘိဝံသ" },
      { id: "U3iAus0BN20", title: "ပါချုပ်ဆရာတော်ဘုရားကြီး ဒေါက်တာအရှင်နန္ဒမာလာဘိဝံသ ဟောကြားတော်မူသော တရားဒေဿနာတော်" },
    ],
  },
  {
    person: "မဟာဗောဓိမြိုင်ဆရာတော်",
    videos: [
      { id: "_uxDjdayeNU", title: "ညနေဘ၀နေမ၀င်မီတရားတော် ကျေးဇူးတော်ရှင် (မဟာဗောဓိမြိုင်ဆရာတော်ဘုရား) တရားအစဆုံး" },
      { id: "0La53McmV9g", title: "သားသမီးမြေးတို့၏ထင်းမီးပမာ  - မဟာဗောဓိမြိုင်ဆရာတော်" },
      { id: "BFZmn3Vd5oI", title: "မဟာဗောဓိမြိုင်ဆရာတော်ကြီး၏ \"နေ့စဥ်ပို့သမေတ္တာဓါတ်\"" },
      { id: "FBb6mEPrrss", title: "မဟာဗောဓိမြိုင်ဆရာတော်ဘုရားကြီး အဆုံးမ" },
      { id: "GZTAS-Y8tKk", title: "မဟာဗောဓိမြိုင်ဆရာတော်ကြီး အပ္ပမာဒေန သမ္မာဒေထ" },
      { id: "Yc4R30iuZhw", title: "မသေလမ်းကို ပြသောသတိ - မဟာဗောဓိမြိုင်ဆရာတော်" },
      { id: "1qq2edkIVl4", title: "Maha Bodhi Sayadaw: Alms Walk and Dhamma Talk (1 of 2)" },
      { id: "XpEeg7Jkn10", title: "#မဟာဗောဓိမြိုင်ဆရာတော် l ဒုက္ခအဆုံးနေရာ၌ ငြိမ်းချမ်းခြင်း l တရားတော်" },
      { id: "HP9hKE769cI", title: "သရဏဂုဏ်ခံသောသီလ | #မဟာဗောဓိမြိုင်ဆရာတော်" },
      { id: "FxilC2g_eg4", title: "မဟာဗောဓိမြိုင်ဆရာတော်ကြီး စုစည်းမှု(၁၃) - တရားရှုမှတ်နည်း အလုပ်ပေးတရားတော်" },
      { id: "FIG7uMmxgmI", title: "မနက်တိုင်းဖွင့်ပြီး မေတ္တာခံယူပါ - မဟာဗောဓိမြိုင်ဆရာတော်ဘုရားကြီး" },
      { id: "wWBXpRMA4Jg", title: "မဟာဗောဓိမြိုင်ဆရာတော်ဘုရားကြီး မေတ္တာသစ္စာဖြင့် ရွတ်ဆိုသော ဓမ္မစကြာ၊ ပရိမိတ္တဇာလသုတ်၊ မေတ္တာပို့။" },
      { id: "BuT9I2Yw5nw", title: "မဟာဗောဓိမြိုင် ဆရာတော်ဘုရားကြီး ဟောကြားသော မလိုချင်တေ့ာတဲ့နေရာ တရားတော်" },
      { id: "OUaMNbjDOgg", title: "မဟာဗောဓိမြိုင်ဆရာတော် - ကံကောင်းအောင်လုပ်ကြပါ တရားတော်" },
      { id: "O-tOm_Fhl90", title: "သရဏဂုံတည်ခြင်း၏ ကြောင်း-ကျိုးပြ | မဟာဗောဓိမြိုင်ဆရာတော်ဘုရားကြီး" },
      { id: "iz-PGMEmrwg", title: "မဟာဗောဓိမြိုင်ဆရာတော်ကြီး စုစည်းမှု (၁၁) - ကမ္မဌာန်းထိုင်ခြင်းနှင့်ဖြစ်ပျက်ကိုရှုမှတ်ပုံ တရားတော်" },
    ],
  },
          ];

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
  const [coverUrls, setCoverUrls] = useState<Record<string, string>>({});
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [cachedUrls, setCachedUrls] = useState<Record<string, string>>({});
  const [shareNotice, setShareNotice] = useState("");
  const [bookAuthor, setBookAuthor] = useState("all");
  const [bookSearch, setBookSearch] = useState("");
  const [talkAuthor, setTalkAuthor] = useState("all");
  const [talkSearch, setTalkSearch] = useState("");
  const [videoAuthor, setVideoAuthor] = useState("all");
  const [videoSearch, setVideoSearch] = useState("");
  const [pdfViewer, setPdfViewer] = useState<{ title: string; url: string } | null>(null);
  const [pdfMinimized, setPdfMinimized] = useState(false);
  const [pdfPage, setPdfPage] = useState<{ page: number; total: number }>({ page: 1, total: 0 });
  const handlePdfPage = useCallback((page: number, total: number) => {
    setPdfPage((old) => (old.page === page && old.total === total ? old : { page, total }));
  }, []);
  const openPdf = (title: string, url: string) => {
    setPdfViewer({ title, url });
    setPdfMinimized(false);
    setPdfPage({ page: 1, total: 0 });
  };
  const [libraryTab, setLibraryTab] = useState<"books" | "audio" | "video">("books");
  const [savingFile, setSavingFile] = useState<Record<string, number | null>>({});
  // အပေါ်မှာ ကပ်နေသော mini-player (အသံ/ရေဒီယို/ဗီဒီယို) — scroll လုပ်လည်း play/pause လွယ်သည်။
  const [nowPlaying, setNowPlaying] = useState<{
    type: "audio" | "youtube" | "video";
    title: string;
    subtitle?: string;
    src: string;
  } | null>(null);
  const [miniPlaying, setMiniPlaying] = useState(false);
  const miniMediaRef = useRef<HTMLMediaElement | null>(null);

  // ဖုန်း notification / lock screen မှာ ဓမ္မ play/pause/seek controls ပေါ်ရန်။
  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    const session = navigator.mediaSession;
    if (!nowPlaying) {
      session.metadata = null;
      session.playbackState = "none";
      return;
    }
    try {
      session.metadata = new MediaMetadata({
        title: nowPlaying.title,
        artist: nowPlaying.subtitle || "ပဉ္စရာ ဓမ္မ",
        album: "သစ္စာဓမ္မ",
        artwork: [
          { src: "/pyinsara-logo.jpg", sizes: "512x512", type: "image/jpeg" },
        ],
      });
    } catch { /* MediaMetadata မရသော browser */ }
    session.playbackState = miniPlaying ? "playing" : "paused";
    const el = () => miniMediaRef.current;
    const handlers: [MediaSessionAction, MediaSessionActionHandler | null][] = [
      ["play", () => { void el()?.play().catch(() => null); }],
      ["pause", () => el()?.pause()],
      ["seekbackward", (d) => { const m = el(); if (m) m.currentTime = Math.max(0, m.currentTime - (d.seekOffset || 10)); }],
      ["seekforward", (d) => { const m = el(); if (m) m.currentTime = Math.min(m.duration || Infinity, m.currentTime + (d.seekOffset || 10)); }],
      ["seekto", (d) => { const m = el(); if (m && d.seekTime != null) m.currentTime = d.seekTime; }],
      ["stop", () => { el()?.pause(); setNowPlaying(null); setMiniPlaying(false); }],
    ];
    // YouTube iframe ကို အပြင်က ထိန်းမရလို့ metadata ပဲ ပြသည်။
    for (const [action, handler] of handlers) {
      try { session.setActionHandler(action, nowPlaying.type === "youtube" ? null : handler); } catch { /* unsupported action */ }
    }
    return () => {
      for (const [action] of handlers) {
        try { session.setActionHandler(action, null); } catch { /* ignore */ }
      }
    };
  }, [nowPlaying, miniPlaying]);
  // embed ပိတ်ထားသည်ဟု စစ်တွေ့သော YouTube id များ (cache ရှိလျှင် ချက်ချင်းဖျောက်သည်)။
  const [hiddenYoutubeIds, setHiddenYoutubeIds] = useState<ReadonlySet<string>>(() => {
    if (typeof window === "undefined") return new Set();
    const now = Date.now();
    return new Set(
      Object.entries(readYoutubeEmbedCache())
        .filter(([, v]) => v && !v.ok && now - v.at < YOUTUBE_EMBED_CACHE_TTL)
        .map(([id]) => id),
    );
  });

  function updateMediaPosition(el: HTMLMediaElement) {
    if (!("mediaSession" in navigator) || !Number.isFinite(el.duration) || el.duration <= 0) return;
    try {
      navigator.mediaSession.setPositionState({
        duration: el.duration,
        playbackRate: el.playbackRate,
        position: Math.min(el.currentTime, el.duration),
      });
    } catch { /* live radio စသည်တွင် position မရပါ */ }
  }

  const saveToPhone = async (key: string, url: string, title: string, ext: string) => {
    if (key in savingFile) return;
    setSavingFile((old) => ({ ...old, [key]: null }));
    await downloadFileToPhone(url, title, ext, (pct) =>
      setSavingFile((old) => ({ ...old, [key]: pct })),
    );
    setSavingFile((old) => {
      const next = { ...old };
      delete next[key];
      return next;
    });
  };
  const savingLabel = (key: string) =>
    savingFile[key] === null
      ? "သိမ်းနေသည်…"
      : `သိမ်းနေသည် ${savingFile[key]}%`;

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

    // cover_path ကော်လံ မရှိသေးလျှင် ၎င်းမပါဘဲ ပြန်ဖတ်သည် (tolerant)။
    const loadBooks = async () => {
      const withCover = await supabase
        .from("community_books")
        .select(
          "id,title,description,file_path,file_type,category,author_name,teacher_name,download_allowed,cover_path,created_at"
        )
        .eq("is_active", true)
        .order("created_at", { ascending: false });
      if (!withCover.error) return withCover;
      return supabase
        .from("community_books")
        .select(
          "id,title,description,file_path,file_type,category,author_name,teacher_name,download_allowed,created_at"
        )
        .eq("is_active", true)
        .order("created_at", { ascending: false });
    };

    const [bookResult, mediaResult, downloadResult] = await Promise.all([
      loadBooks(),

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
        "တရားတော်များ ဖတ်မရပါ။ " + mediaResult.error.message
      );
    }

    const bookRows = (bookResult.data || []) as Book[];
    const mediaRows = ((mediaResult.data || []) as Media[]).map((item) => ({
      ...item,
      media_type: normalizeMediaType(item.media_type),
    }));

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

    // အဖုံးပုံများ (cover) — signed URL မရလျှင် ပုံမပြဘဲ ကျော်သွားသည်။
    try {
      const coverRequests = [
        ...mediaRows
          .filter((item) => item.cover_path)
          .map(async (item) => {
            const { data } = await supabase.storage
              .from("dhamma-media")
              .createSignedUrl(item.cover_path!, 3600);
            return data?.signedUrl
              ? [`media-${item.id}`, data.signedUrl] as const
              : null;
          }),
        ...bookRows
          .filter((item) => item.cover_path)
          .map(async (item) => {
            const { data } = await supabase.storage
              .from("community-books")
              .createSignedUrl(item.cover_path!, 3600);
            return data?.signedUrl
              ? [`book-${item.id}`, data.signedUrl] as const
              : null;
          }),
      ];
      const covers = await Promise.all(coverRequests);
      setCoverUrls(
        Object.fromEntries(covers.filter(Boolean) as [string, string][])
      );
    } catch {
      setCoverUrls({});
    }

    // အော့ဖ်လိုင်း သိမ်းထားသော ဖိုင်များ Cache Storage ထဲတွင် ရှိမရှိ စစ်သည်။
    try {
      if ("caches" in window) {
        const cache = await caches.open(OFFLINE_CACHE);
        const entries: [string, string][] = [];
        for (const item of (downloadResult.data || []) as DownloadItem[]) {
          const hit = await cache.match(offlineKey(item.item_type, item.item_id));
          if (hit) {
            const blob = await hit.blob();
            entries.push([
              `${item.item_type}-${item.item_id}`,
              URL.createObjectURL(blob),
            ]);
          }
        }
        setCachedUrls(Object.fromEntries(entries));
      }
    } catch {
      // Cache မရလျှင် signed URL လမ်းကြောင်းအတိုင်း ဆက်သုံးသည်။
    }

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

  // တစ်ခုဖွင့်လျှင် ကျန်အသံ/ဗီဒီယိုများ အလိုအလျောက် ရပ်သည် (radio + talks + DB audio/video)။
  useEffect(() => {
    const onPlay = (event: Event) => {
      const current = event.target;
      if (!(current instanceof HTMLMediaElement)) return;
      document
        .querySelectorAll<HTMLMediaElement>("audio, video")
        .forEach((el) => {
          if (el !== current && !el.paused) el.pause();
        });
    };
    document.addEventListener("play", onPlay, true);
    return () => document.removeEventListener("play", onPlay, true);
  }, []);

  // YouTube embed ရမရ နောက်ကွယ်မှာ စစ်သည် — ပထမ render ကို မပိတ်ပါ။
  // 401/403/404 ဆိုလျှင် ဖျောက်သည်။ network အမှားဆိုလျှင် fail-open (ဆက်ပြသည်)။
  useEffect(() => {
    const ids = new Set<string>();
    for (const group of dhammaVideoGroups) {
      for (const video of group.videos) ids.add(video.id);
    }
    for (const item of media) {
      if (item.media_type.startsWith("youtube") && item.youtube_url) {
        const id = youtubeId(item.youtube_url);
        if (id) ids.add(id);
      }
    }
    const cache = readYoutubeEmbedCache();
    const now = Date.now();
    const pending = [...ids].filter((id) => {
      const hit = cache[id];
      return !hit || now - hit.at >= YOUTUBE_EMBED_CACHE_TTL;
    });
    if (pending.length === 0) return;

    let cancelled = false;
    let cursor = 0;
    const persistCache = () => {
      try {
        window.localStorage.setItem(
          YOUTUBE_EMBED_CACHE_KEY,
          JSON.stringify(cache),
        );
      } catch {
        // cache သိမ်းမရလျှင်လည်း app ဆက်အလုပ်လုပ်သည်။
      }
    };
    const checkOne = async (id: string) => {
      try {
        const response = await fetch(
          `https://www.youtube.com/oembed?url=${encodeURIComponent(
            `https://www.youtube.com/watch?v=${id}`,
          )}&format=json`,
        );
        if (cancelled) return;
        if (response.ok) {
          cache[id] = { ok: true, at: Date.now() };
          persistCache();
        } else if ([401, 403, 404].includes(response.status)) {
          cache[id] = { ok: false, at: Date.now() };
          persistCache();
          setHiddenYoutubeIds((old) =>
            old.has(id) ? old : new Set(old).add(id),
          );
        }
        // တခြား status ဆိုလျှင် fail-open — cache မသိမ်းဘဲ နောက်တစ်ခါ ပြန်စစ်သည်။
      } catch {
        // network အမှား — fail-open၊ ဗီဒီယို ဆက်ပြထားသည်။
      }
    };
    const worker = async () => {
      while (!cancelled && cursor < pending.length) {
        await checkOne(pending[cursor++]);
      }
    };
    void Promise.all(
      Array.from({ length: Math.min(6, pending.length) }, () => worker()),
    );
    return () => {
      cancelled = true;
    };
  }, [media]);

  // ဖွင့်နေဆဲ/ဖွင့်ထားသော ဗီဒီယို embed ပိတ်ထားသည်ဟု တွေ့လျှင် ပိတ်လိုက်သည်။
  useEffect(() => {
    if (
      nowPlaying?.type === "youtube" &&
      hiddenYoutubeIds.has(youtubeId(nowPlaying.src))
    ) {
      setNowPlaying(null);
    }
    if (
      selected &&
      "media_type" in selected &&
      selected.media_type.startsWith("youtube") &&
      selected.youtube_url &&
      hiddenYoutubeIds.has(youtubeId(selected.youtube_url))
    ) {
      setSelected(null);
    }
  }, [hiddenYoutubeIds, nowPlaying, selected]);

  // အနာဂတ် scheduled_at ရှိသော live မဟုတ်သည့် အကြောင်းအရာများကို မပြသေးပါ။
  // လာမည့် live ကိုတော့ အချိန်နှင့်တကွ ပြသည်။
  const visibleMedia = useMemo(() => {
    const now = Date.now();
    return media.filter((item) => {
      if (
        item.media_type.startsWith("youtube") &&
        item.youtube_url &&
        hiddenYoutubeIds.has(youtubeId(item.youtube_url))
      ) {
        return false;
      }
      if (!item.scheduled_at) return true;
      const at = new Date(item.scheduled_at).getTime();
      if (Number.isNaN(at) || at <= now) return true;
      return item.media_type === "youtube_live" && item.content_status !== "ended";
    });
  }, [media, hiddenYoutubeIds]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const item of [...visibleMedia, ...books]) {
      const c = item.category?.trim();
      if (c) set.add(c);
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [visibleMedia, books]);

  const videoAuthors = useMemo(() => {
    const names = dhammaVideoGroups
      .filter((g) => g.videos.some((v) => !hiddenYoutubeIds.has(v.id)))
      .map((g) => g.person);
    for (const item of visibleMedia) {
      if (!["video", "youtube_video", "youtube_live", "youtube_replay"].includes(item.media_type)) continue;
      for (const name of [item.teacher_name?.trim(), item.category?.trim()]) {
        if (name && !names.includes(name)) names.push(name);
      }
    }
    return names;
  }, [visibleMedia, hiddenYoutubeIds]);

  const dbVideos = useMemo(() => {
    const term = videoSearch.trim().toLowerCase();
    return visibleMedia.filter((item) => {
      if (!["video", "youtube_video", "youtube_live", "youtube_replay"].includes(item.media_type)) return false;
      if (videoAuthor !== "all" && item.teacher_name?.trim() !== videoAuthor && item.category?.trim() !== videoAuthor) return false;
      const text = [item.title, item.teacher_name, item.category].filter(Boolean).join(" ").toLowerCase();
      return !term || text.includes(term);
    });
  }, [visibleMedia, videoAuthor, videoSearch]);

  const videoCount =
    dbVideos.length +
    dhammaVideoGroups
      .filter((g) => videoAuthor === "all" || g.person === videoAuthor)
      .reduce((sum, g) => {
        const term = videoSearch.trim().toLowerCase();
        return sum + g.videos.filter((v) => !hiddenYoutubeIds.has(v.id) && (!term || `${g.person} ${v.title}`.toLowerCase().includes(term))).length;
      }, 0);

  // နေ့စဉ် ဓမ္မ — ရက်စွဲအလိုက် deterministic ရွေးချယ်မှု (တူညီသောနေ့တွင် တူညီသည်)။
  const dailyItem = useMemo(() => {
    const pool: (Book | Media)[] = [...visibleMedia, ...books].sort((a, b) =>
      a.id.localeCompare(b.id)
    );
    if (pool.length === 0) return null;
    const now = new Date();
    const dayNumber = Math.floor(
      Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000
    );
    return pool[((dayNumber % pool.length) + pool.length) % pool.length];
  }, [visibleMedia, books]);

  const filteredBooks = useMemo(() => {
    const term = search.trim().toLowerCase();

    if (tab !== "all" && tab !== "books") return [];

    return books.filter((item) => {
      if (categoryFilter !== "all" && item.category?.trim() !== categoryFilter)
        return false;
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
  }, [books, search, tab, categoryFilter]);

  const filteredMedia = useMemo(() => {
    const term = search.trim().toLowerCase();

    return visibleMedia.filter((item) => {
      if (categoryFilter !== "all" && item.category?.trim() !== categoryFilter)
        return false;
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
  }, [visibleMedia, search, tab, categoryFilter]);

  const openItem = (item: Book | Media) => {
    setSelected(item);
  };

  const shareItem = async (item: Book | Media) => {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: item.title, text: item.title, url });
        return;
      }
      throw new Error("share unavailable");
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      try {
        await navigator.clipboard.writeText(`${item.title}\n${url}`);
        setShareNotice("လင့်ခ်ကို ကူးယူပြီးပါပြီ။");
      } catch {
        setShareNotice(url);
      }
    }
  };

  // အော့ဖ်လိုင်း cache ရှိလျှင် ၎င်းကို၊ မရှိလျှင် signed URL ကို သုံးသည်။
  const fileUrl = (key: string) => cachedUrls[key] || urls[key] || "";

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
      alert("ဒီဖိုင်ကို ဒေါင်းလုဒ် လုပ်ခွင့် မပြုထားပါ။");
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
      alert("သိမ်းဆည်းစာရင်း သိမ်းမရပါ။ " + insertError.message);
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

    // အော့ဖ်လိုင်းအတွက် Cache Storage ထဲ သိမ်းရန် ကြိုးစားသည်။
    // မအောင်မြင်လျှင် (CORS/နေရာမလုံလောက်) signed URL ဖွင့်ခြင်းသာ ဆက်လုပ်သည်။
    try {
      if ("caches" in window) {
        const response = await fetch(url);
        if (response.ok) {
          const cache = await caches.open(OFFLINE_CACHE);
          await cache.put(offlineKey(itemType, itemId), response.clone());
          const blob = await response.blob();
          setCachedUrls((old) => ({
            ...old,
            [key]: URL.createObjectURL(blob),
          }));
        }
      }
    } catch {
      // အော့ဖ်လိုင်း သိမ်းမရသော်လည်း စာရင်းသိမ်းခြင်းမှာ အောင်မြင်ပြီးဖြစ်သည်။
    }

    window.open(url, "_blank", "noopener,noreferrer");
  };

  const removeDownload = async (download: DownloadItem) => {
    const { error: deleteError } = await supabase
      .from("dhamma_downloads")
      .delete()
      .eq("user_id", userId)
      .eq("item_type", download.item_type)
      .eq("item_id", download.item_id);

    if (deleteError) {
      alert("စာရင်းဖျက်မရပါ။ " + deleteError.message);
      return;
    }

    setDownloads((old) => old.filter((x) => x.id !== download.id));
    try {
      if ("caches" in window) {
        const cache = await caches.open(OFFLINE_CACHE);
        await cache.delete(offlineKey(download.item_type, download.item_id));
      }
    } catch {
      // cache ဖျက်မရလျှင်လည်း စာရင်းဖယ်ရှားမှုကို မထိခိုက်ပါ။
    }
    setCachedUrls((old) => {
      const next = { ...old };
      delete next[`${download.item_type}-${download.item_id}`];
      return next;
    });
  };

  const downloadTitle = (item: DownloadItem) => {
    if (item.item_type === "book") {
      return books.find((x) => x.id === item.item_id)?.title || "စာအုပ်";
    }

    return media.find((x) => x.id === item.item_id)?.title || "တရားတော်";
  };

  const downloadUrl = (item: DownloadItem) =>
    fileUrl(`${item.item_type}-${item.item_id}`);

  const isBook = (item: Book | Media): item is Book =>
    "file_type" in item;

  const isMedia = (item: Book | Media): item is Media =>
    "media_type" in item;

  const playInTop = (item: Media) => {
    const subtitle = item.teacher_name || mediaLabel(item);
    if (item.media_type.startsWith("youtube")) {
      const embed = item.youtube_url ? youtubeEmbed(item.youtube_url) : "";
      if (!embed) return;
      setNowPlaying({
        type: "youtube",
        title: item.title,
        subtitle,
        src: `${embed}${embed.includes("?") ? "&" : "?"}autoplay=1&rel=0`,
      });
    } else {
      const src = fileUrl(`media-${item.id}`);
      if (!src) return;
      setNowPlaying({
        type: item.media_type === "audio" ? "audio" : "video",
        title: item.title,
        subtitle,
        src,
      });
    }
    closeViewer();
  };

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
        <div className="aspect-video overflow-hidden rounded-2xl bg-black shadow-md ring-1 ring-[#541522]/20">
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
        <p className="rounded-2xl border border-[#e2c17d]/70 bg-[#fffaf0] p-4 text-sm leading-6 text-[#8a5a12]">
          YouTube Link မှန်ကန်မှုကို စစ်ဆေးပေးပါ။
        </p>
      );
    }

    if (item.media_type === "audio") {
      return fileUrl(`media-${item.id}`) ? (
        <audio
          controls
          preload="none"
          src={fileUrl(`media-${item.id}`)}
          className="w-full rounded-full bg-[#f7f1e8] ring-1 ring-[#e2c17d]/60"
        />
      ) : (
        <p className="rounded-2xl border border-[#e2c17d]/70 bg-[#fffaf0] p-4 text-sm leading-6 text-[#8a5a12]">
          အသံဖိုင်ကို ဖွင့်မရသေးပါ။
        </p>
      );
    }

    return fileUrl(`media-${item.id}`) ? (
      <video
        controls
        playsInline
        preload="metadata"
        src={fileUrl(`media-${item.id}`)}
        className="aspect-video w-full rounded-2xl bg-black shadow-md ring-1 ring-[#541522]/20"
      />
    ) : (
      <p className="rounded-2xl border border-[#e2c17d]/70 bg-[#fffaf0] p-4 text-sm leading-6 text-[#8a5a12]">
        ဗီဒီယိုဖိုင်ကို ဖွင့်မရသေးပါ။
      </p>
    );
  };

  const mediaLabel = (item: Media) => {
    if (item.media_type === "audio") return "အသံတရား";
    if (item.media_type === "video") return "ဗီဒီယို";
    if (item.media_type === "youtube_live") return "YouTube LIVE တိုက်ရိုက်";
    if (item.media_type === "youtube_replay") return "ပြန်လည်ကြည့်ရှုရန်";
    return "YouTube ဗီဒီယို";
  };

  const visibleCount =
    filteredBooks.length + filteredMedia.length;

  const filteredLibraryBooks = thitsarparamiBooks.filter((book) => {
    const term = bookSearch.trim().toLowerCase();
    return (
      (bookAuthor === "all" || book.author === bookAuthor) &&
      (!term || `${book.title} ${book.author}`.toLowerCase().includes(term))
    );
  });

  const filteredTalks = thitsarparamiTalks.filter((talk) => {
    const term = talkSearch.trim().toLowerCase();
    return (
      (talkAuthor === "all" || talk.author === talkAuthor) &&
      (!term ||
        `${talk.title} ${talk.author} ${talk.album}`.toLowerCase().includes(term))
    );
  });

  const showDbSection =
    !loading &&
    (books.length > 0 || visibleMedia.length > 0 || downloads.length > 0);

  const closeViewer = () => setSelected(null);

  useEffect(() => {
    if (!selected && !pdfViewer) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeViewer();
        if (pdfViewer && !pdfMinimized) setPdfMinimized(true);
        else { setPdfViewer(null); setPdfMinimized(false); }
      }
    };

    window.addEventListener("keydown", onKeyDown);

    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selected, pdfViewer, pdfMinimized]);

  return (
    <main className="min-h-screen bg-[#f8f1e6] text-[#302326] antialiased">
      <section className="relative overflow-hidden bg-gradient-to-br from-[#2a0a12] via-[#541522] to-[#791e30] px-4 pb-6 pt-6 text-white sm:px-6 sm:pb-8 sm:pt-8">
        <div className="pointer-events-none absolute -right-8 -top-14 select-none text-[190px] leading-none text-[#e2c17d]/10 sm:text-[240px]">
          ☸
        </div>
        <div className="pointer-events-none absolute -bottom-24 -left-16 h-56 w-56 rounded-full border border-[#e2c17d]/15" />
        <div className="pointer-events-none absolute -bottom-16 -left-8 h-40 w-40 rounded-full border border-[#e2c17d]/10" />

        <div className="relative mx-auto max-w-6xl">
          <p className="flex items-center gap-3 text-[11px] font-bold tracking-[0.28em] text-[#e2c17d] sm:text-xs">
            <span className="h-px w-10 shrink-0 bg-gradient-to-r from-transparent to-[#e2c17d]" />
            PYINSARA သစ္စာဓမ္မ
          </p>

          <div className="mt-3 flex items-center gap-2.5">
            <span className="text-2xl leading-none text-[#e2c17d] sm:text-3xl">❀</span>
            <h1 className="text-3xl font-black leading-[1.25] tracking-wide sm:text-4xl">
              သစ္စာဓမ္မ
            </h1>
          </div>

          <p className="mt-2 text-xs leading-6 tracking-wide text-[#e2c17d]/85">
            ဓမ္မကို လေ့လာခြင်းသည် စိတ်၏အလင်းရောင်
          </p>
        </div>
      </section>

      <div className="mx-auto max-w-6xl space-y-5 px-3.5 py-5 sm:px-5 sm:py-8 md:space-y-8 md:px-8 md:py-11">
        {nowPlaying && (
          <section className="sticky top-2 z-40 overflow-hidden rounded-2xl bg-[#2a0a12] text-white shadow-[0_14px_40px_rgba(42,10,18,0.35)] ring-1 ring-[#e2c17d]/60">
            <div className="flex items-center gap-2 px-3 py-2">
              <span className="shrink-0 text-base leading-none">
                {nowPlaying.type === "audio" ? "🎧" : "🎬"}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold leading-5">{nowPlaying.title}</p>
                {nowPlaying.subtitle && (
                  <p className="truncate text-[11px] leading-4 text-[#e2c17d]">{nowPlaying.subtitle}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => { setNowPlaying(null); setMiniPlaying(false); }}
                aria-label="ပိတ်ရန်"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-sm font-bold active:scale-95"
              >
                ✕
              </button>
            </div>
            {nowPlaying.type === "audio" ? (
              <audio
                key={nowPlaying.src}
                ref={(node) => { miniMediaRef.current = node; }}
                controls
                autoPlay
                src={nowPlaying.src}
                onPlay={() => setMiniPlaying(true)}
                onPause={() => setMiniPlaying(false)}
                onEnded={() => setMiniPlaying(false)}
                onTimeUpdate={(e) => updateMediaPosition(e.currentTarget)}
                className="h-10 w-full px-2 pb-2"
              />
            ) : nowPlaying.type === "youtube" ? (
              <iframe
                key={nowPlaying.src}
                src={nowPlaying.src}
                title={nowPlaying.title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
                className="aspect-video max-h-[42vh] w-full border-0 bg-black"
              />
            ) : (
              <video
                key={nowPlaying.src}
                ref={(node) => { miniMediaRef.current = node; }}
                controls
                autoPlay
                playsInline
                src={nowPlaying.src}
                onPlay={() => setMiniPlaying(true)}
                onPause={() => setMiniPlaying(false)}
                onEnded={() => setMiniPlaying(false)}
                onTimeUpdate={(e) => updateMediaPosition(e.currentTarget)}
                className="aspect-video max-h-[42vh] w-full bg-black"
              />
            )}
          </section>
        )}
        {pdfViewer && pdfMinimized && (
          <section className="sticky top-2 z-40 overflow-hidden rounded-2xl bg-[#2a0a12] text-white shadow-[0_14px_40px_rgba(42,10,18,0.35)] ring-1 ring-[#e2c17d]/60">
            <div className="flex items-center gap-2 px-3 py-2">
              <span className="shrink-0 text-base leading-none">📚</span>
              <button type="button" onClick={() => setPdfMinimized(false)} className="min-w-0 flex-1 text-left active:scale-[0.99]">
                <p className="truncate text-xs font-bold leading-5">{pdfViewer.title}</p>
                <p className="truncate text-[11px] leading-4 text-[#e2c17d]">
                  {pdfPage.total > 0 ? `စာမျက်နှာ ${pdfPage.page} / ${pdfPage.total} · ဆက်ဖတ်ရန် နှိပ်ပါ` : "ဆက်ဖတ်ရန် နှိပ်ပါ"}
                </p>
              </button>
              <button type="button" onClick={() => setPdfMinimized(false)} className="h-8 shrink-0 whitespace-nowrap rounded-full bg-[#e2c17d] px-3 text-[11px] font-black text-[#541522] active:scale-95">
                ဆက်ဖတ်ရန်
              </button>
              <button type="button" onClick={() => { setPdfViewer(null); setPdfMinimized(false); }} aria-label="စာအုပ် ပိတ်ရန်" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-sm font-bold active:scale-95">
                ✕
              </button>
            </div>
          </section>
        )}
        {dailyItem && !loading && (
          <section className="overflow-hidden rounded-[1.75rem] border border-[#e2c17d]/60 bg-gradient-to-br from-[#fffaf0] via-white to-[#fdf3df] shadow-[0_14px_40px_rgba(84,21,34,0.10)] ring-1 ring-white/60">
            <div className="flex flex-col gap-4 p-4 sm:p-5 md:flex-row md:items-center md:gap-6 md:p-7">
              {coverUrls[`${isBook(dailyItem) ? "book" : "media"}-${dailyItem.id}`] && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={coverUrls[`${isBook(dailyItem) ? "book" : "media"}-${dailyItem.id}`]}
                  alt=""
                  className="aspect-[16/9] w-full shrink-0 rounded-2xl object-cover shadow-md ring-1 ring-[#541522]/15 sm:aspect-[16/7] md:aspect-[4/3] md:w-44"
                  onError={(e) => { e.currentTarget.style.display = "none"; }}
                />
              )}
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-[10px] font-bold tracking-[0.28em] text-[#a07c2c] before:h-px before:w-6 before:bg-[#e2c17d]">
                  ယနေ့အတွက် ဓမ္မ
                </p>
                <h2 className="mt-2 break-words text-xl font-black leading-8 text-[#541522] md:text-2xl md:leading-9">
                  {dailyItem.title}
                </h2>
                {dailyItem.description && (
                  <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-sm leading-7 text-stone-600">
                    {dailyItem.description}
                  </p>
                )}
                <p className="mt-2.5 text-xs leading-5 text-[#987b5b]">
                  {[
                    dailyItem.category,
                    isBook(dailyItem)
                      ? dailyItem.author_name || dailyItem.teacher_name
                      : dailyItem.teacher_name,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2 md:min-w-44 md:flex-col">
                <button
                  onClick={() => openItem(dailyItem)}
                  className="min-h-11 flex-1 rounded-xl bg-gradient-to-r from-[#541522] to-[#791e30] px-4 py-3 text-[13px] font-bold leading-5 text-white shadow-md shadow-[#541522]/20 transition hover:brightness-110 active:scale-[0.98] sm:flex-none"
                >
                  ဖတ်ရှု / နားဆင်ရန်
                </button>
                <button
                  onClick={() => shareItem(dailyItem)}
                  className="min-h-11 flex-1 rounded-xl border border-[#e2c17d] bg-[#fffaf0] px-4 py-3 text-[13px] font-bold leading-5 text-[#791e30] transition hover:bg-[#f7ecd4] active:scale-[0.98] sm:flex-none"
                >
                  မျှဝေရန်
                </button>
              </div>
            </div>
            {shareNotice && (
              <p className="mx-4 mb-4 break-all rounded-xl bg-[#fbf5ea] px-3.5 py-2.5 text-xs leading-5 text-[#8a5a12] sm:mx-5 md:mx-7">
                {shareNotice}
              </p>
            )}
          </section>
        )}

        <section className="overflow-hidden rounded-[1.75rem] border border-[#e2c17d]/60 bg-gradient-to-br from-[#541522] to-[#791e30] p-4 text-white shadow-[0_14px_40px_rgba(84,21,34,0.18)] sm:p-5">
          <div className="flex items-center gap-2.5">
            <span className="text-xl leading-none text-[#e2c17d]">☸</span>
            <h2 className="text-lg font-black leading-7">သစ္စာပါရမီ ဓမ္မအလှူ</h2>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-1 rounded-full bg-white/10 p-1 ring-1 ring-[#e2c17d]/40">
            {([
              { id: "books", label: "📚 စာအုပ်များ" },
              { id: "audio", label: "🎧 အသံဖိုင်များ" },
              { id: "video", label: "🎬 ဗီဒီယိုများ" },
            ] as const).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setLibraryTab(item.id)}
                className={`whitespace-nowrap rounded-full px-1 py-2 text-[11px] font-bold leading-5 active:scale-[0.98] ${
                  libraryTab === item.id
                    ? "bg-[#e2c17d] text-[#541522]"
                    : "text-[#f3dfae]"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {libraryTab === "audio" && (
          <>
          <div className="mt-3 rounded-2xl bg-white/10 p-3 ring-1 ring-[#e2c17d]/40">
            <p className="text-sm font-bold leading-6 text-[#f3dfae]">
              📻 ၂၄နာရီ ဓမ္မရေဒီယို
            </p>
            <button
              type="button"
              onClick={() =>
                setNowPlaying({
                  type: "audio",
                  title: "၂၄နာရီ ဓမ္မရေဒီယို",
                  subtitle: "သစ္စာပါရမီ ဓမ္မအလှူ",
                  src: "https://radio.thitsarparami.org/listen/radio/radio.mp3",
                })
              }
              className="mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[#e2c17d] px-4 py-2.5 text-sm font-bold text-[#541522] active:scale-[0.98]"
            >
              {nowPlaying?.src.includes("radio.thitsarparami") && miniPlaying ? "⏸ ရေဒီယို ဖွင့်နေသည် (အပေါ်မှာ ရပ်နိုင်သည်)" : "▶ ရေဒီယို ဖွင့်ရန်"}
            </button>
          </div>

          </>
          )}

          {libraryTab === "books" && (
          <>
          <h3 className="mt-4 text-sm font-black leading-6 text-[#f3dfae]">
            📚 ဓမ္မစာအုပ်များ ({filteredLibraryBooks.length} အုပ်)
          </h3>
          <input
            value={bookSearch}
            onChange={(event) => setBookSearch(event.target.value)}
            placeholder="စာအုပ်အမည်၊ ဆရာတော်အမည် ရှာရန်..."
            className="mt-2 min-h-[44px] w-full rounded-full border border-[#e2c17d]/50 bg-white/10 px-4 py-2.5 text-sm text-white outline-none placeholder:text-[#e2c17d]/70 focus:bg-white/15"
          />
          <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1">
            {["all", ...Array.from(new Set(thitsarparamiBooks.map((b) => b.author)))].map(
              (author) => (
                <button
                  key={author}
                  type="button"
                  onClick={() => setBookAuthor(author)}
                  className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-bold leading-5 active:scale-[0.98] ${
                    bookAuthor === author
                      ? "bg-[#e2c17d] text-[#541522]"
                      : "bg-white/10 text-[#f3dfae] ring-1 ring-[#e2c17d]/40"
                  }`}
                >
                  {author === "all" ? "အားလုံး" : author}
                </button>
              ),
            )}
          </div>
          {filteredLibraryBooks.length === 0 && (
            <p className="mt-3 rounded-2xl bg-white/10 px-4 py-3 text-center text-xs font-bold leading-5 text-[#f3dfae]">
              ရှာဖွေမှုနဲ့ ကိုက်ညီတဲ့ စာအုပ် မတွေ့ပါ။
            </p>
          )}
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {filteredLibraryBooks.map((book) => (
              <div
                key={book.pdf}
                className="flex flex-col overflow-hidden rounded-2xl bg-[#fffaf0] text-[#541522]"
              >
                {book.cover ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={book.cover}
                    alt={book.title}
                    loading="lazy"
                    className="aspect-[3/4] w-full object-cover"
                  />
                ) : (
                  <div className="grid aspect-[3/4] w-full place-items-center bg-[#f7ecd4] text-4xl">
                    📚
                  </div>
                )}
                <div className="flex flex-1 flex-col p-2">
                  <p className="line-clamp-2 text-xs font-bold leading-5">{book.title}</p>
                  <p className="mt-0.5 line-clamp-1 text-[11px] leading-4 text-stone-500">
                    {book.author}
                  </p>
                  <div className="mt-auto flex gap-1.5 pt-2">
                    <button
                      type="button"
                      onClick={() => openPdf(book.title, book.pdf)}
                      className="flex h-8 min-w-0 flex-1 items-center justify-center whitespace-nowrap rounded-full bg-[#541522] px-1 text-center text-xs font-bold leading-4 text-[#f3dfae] active:scale-[0.98]"
                    >
                      ဖတ်ရန်
                    </button>
                    <button
                      type="button"
                      disabled={book.pdf in savingFile}
                      onClick={() => saveToPhone(book.pdf, book.pdf, book.title, ".pdf")}
                      className="flex h-8 min-w-0 flex-1 items-center justify-center whitespace-nowrap rounded-full border border-[#541522]/30 px-1 text-center text-xs font-bold leading-4 active:scale-[0.98] disabled:opacity-60"
                    >
                      {book.pdf in savingFile ? savingLabel(book.pdf) : "ဒေါင်းလုဒ်"}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          </>
          )}

          {libraryTab === "audio" && (
          <>
          <h3 className="mt-4 text-sm font-black leading-6 text-[#f3dfae]">
            🎧 အသံတရားတော်များ ({filteredTalks.length} ပုဒ်)
          </h3>
          <input
            value={talkSearch}
            onChange={(event) => setTalkSearch(event.target.value)}
            placeholder="တရားတော်အမည်၊ ဆရာတော်အမည် ရှာရန်..."
            className="mt-2 min-h-[44px] w-full rounded-full border border-[#e2c17d]/50 bg-white/10 px-4 py-2.5 text-sm text-white outline-none placeholder:text-[#e2c17d]/70 focus:bg-white/15"
          />
          <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1">
            {["all", ...Array.from(new Set(thitsarparamiTalks.map((t) => t.author)))].map(
              (author) => (
                <button
                  key={author}
                  type="button"
                  onClick={() => setTalkAuthor(author)}
                  className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-bold leading-5 active:scale-[0.98] ${
                    talkAuthor === author
                      ? "bg-[#e2c17d] text-[#541522]"
                      : "bg-white/10 text-[#f3dfae] ring-1 ring-[#e2c17d]/40"
                  }`}
                >
                  {author === "all" ? "အားလုံး" : author}
                </button>
              ),
            )}
          </div>
          {filteredTalks.length === 0 && (
            <p className="mt-3 rounded-2xl bg-white/10 px-4 py-3 text-center text-xs font-bold leading-5 text-[#f3dfae]">
              ရှာဖွေမှုနဲ့ ကိုက်ညီတဲ့ အသံတရားတော် မတွေ့ပါ။
            </p>
          )}
          <div className="mt-2 space-y-2">
            {filteredTalks.map((talk) => (
                <div
                  key={talk.mp3}
                  className="rounded-2xl bg-[#fffaf0] p-3 text-[#541522]"
                >
                  <p className="text-xs font-bold leading-5">{talk.title}</p>
                  <p className="mt-0.5 text-[11px] leading-4 text-stone-500">
                    {talk.author} · {talk.album}
                  </p>
                  <div className="mt-2 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setNowPlaying({
                          type: "audio",
                          title: talk.title,
                          subtitle: `${talk.author} · ${talk.album}`,
                          src: talk.mp3,
                        })
                      }
                      className={`flex h-9 min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-bold active:scale-[0.98] ${
                        nowPlaying?.src === talk.mp3
                          ? "bg-[#541522] text-[#f3dfae]"
                          : "bg-[#f7ecd4] text-[#541522] ring-1 ring-[#e2c17d]"
                      }`}
                    >
                      {nowPlaying?.src === talk.mp3
                        ? miniPlaying ? "⏸ ဖွင့်နေသည်" : "▶ အပေါ်မှာ ဆက်ဖွင့်ရန်"
                        : "▶ နားထောင်ရန်"}
                    </button>
                    <button
                      type="button"
                      disabled={talk.mp3 in savingFile}
                      onClick={() => saveToPhone(talk.mp3, talk.mp3, talk.title, ".mp3")}
                      className="shrink-0 whitespace-nowrap rounded-full border border-[#541522]/30 px-3 py-1.5 text-[11px] font-bold active:scale-[0.98] disabled:opacity-60"
                    >
                      {talk.mp3 in savingFile ? savingLabel(talk.mp3) : "ဒေါင်းလုဒ်"}
                    </button>
                  </div>
                </div>
              ))}
          </div>

          </>
          )}

          {libraryTab === "video" && (
          <>
          <h3 className="mt-4 text-sm font-black leading-6 text-[#f3dfae]">
            🎬 ဗီဒီယိုများ ({videoCount} ပုဒ်)
          </h3>
          <input
            value={videoSearch}
            onChange={(event) => setVideoSearch(event.target.value)}
            placeholder="ဗီဒီယိုအမည်၊ ဆရာတော်အမည် ရှာရန်..."
            className="mt-2 min-h-[44px] w-full rounded-full border border-[#e2c17d]/50 bg-white/10 px-4 py-2.5 text-sm text-white outline-none placeholder:text-[#e2c17d]/70 focus:bg-white/15"
          />
          <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1">
            {["all", ...videoAuthors].map((author) => (
              <button
                key={author}
                type="button"
                onClick={() => setVideoAuthor(author)}
                className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-bold leading-5 active:scale-[0.98] ${
                  videoAuthor === author
                    ? "bg-[#e2c17d] text-[#541522]"
                    : "bg-white/10 text-[#f3dfae] ring-1 ring-[#e2c17d]/40"
                }`}
              >
                {author === "all" ? "အားလုံး" : author}
              </button>
            ))}
          </div>
          {videoCount === 0 && (
            <p className="mt-3 rounded-2xl bg-white/10 px-4 py-3 text-center text-xs font-bold leading-5 text-[#f3dfae]">
              ရှာဖွေမှုနဲ့ ကိုက်ညီတဲ့ ဗီဒီယို မတွေ့ပါ။
            </p>
          )}
          {dbVideos.length > 0 && (
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {dbVideos
                .map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => openItem(item)}
                    className="rounded-2xl bg-[#fffaf0] p-3 text-left text-[#541522] active:scale-[0.98]"
                  >
                    <span className="block text-2xl">🎬</span>
                    <span className="mt-1 line-clamp-2 block text-xs font-bold leading-5">{item.title}</span>
                    <span className="mt-0.5 block text-[11px] leading-4 text-stone-500">{item.teacher_name || mediaLabel(item)}</span>
                  </button>
                ))}
            </div>
          )}
          {dhammaVideoGroups
            .filter((group) => videoAuthor === "all" || group.person === videoAuthor)
            .map((group) => ({
              ...group,
              videos: group.videos.filter((video) => {
                if (hiddenYoutubeIds.has(video.id)) return false;
                const term = videoSearch.trim().toLowerCase();
                return !term || `${group.person} ${video.title}`.toLowerCase().includes(term);
              }),
            }))
            .filter((group) => group.videos.length > 0)
            .map((group) => (
            <div key={group.person} className="mt-4">
              <h3 className="text-sm font-black leading-6 text-[#f3dfae]">
                🎬 {group.person}
              </h3>
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                {group.videos.map((video) => (
                  <figure
                    key={video.id}
                    className="overflow-hidden rounded-2xl bg-[#fffaf0] text-[#541522] ring-1 ring-[#e2c17d]/40"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setNowPlaying({
                          type: "youtube",
                          title: video.title,
                          subtitle: group.person,
                          src: `https://www.youtube-nocookie.com/embed/${video.id}?rel=0&autoplay=1`,
                        })
                      }
                      className="relative block aspect-video w-full overflow-hidden bg-black active:scale-[0.99]"
                      aria-label={`${video.title} ဖွင့်ရန်`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`}
                        alt=""
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute inset-0 grid place-items-center">
                        <span className="grid h-12 w-12 place-items-center rounded-full bg-[#541522]/85 text-lg text-[#f3dfae] ring-2 ring-[#e2c17d]">
                          {nowPlaying?.src.includes(video.id) ? "⏸" : "▶"}
                        </span>
                      </span>
                    </button>
                    <figcaption className="px-3 py-2 text-xs font-bold leading-5">
                      {video.title}
                    </figcaption>
                  </figure>
                ))}
              </div>
            </div>
          ))}

          </>
          )}

          <p className="mt-3 text-[11px] leading-5 text-[#e2c17d]/85">
            အရင်းအမြစ် — သစ္စာပါရမီ ဓမ္မအလှူ
          </p>
        </section>

        {showDbSection && (
        <>
        <section className="rounded-[1.75rem] border border-[#e2c17d]/55 bg-white/95 p-4 shadow-[0_12px_36px_rgba(84,21,34,0.08)] sm:p-5 md:p-7">
          <div className="flex flex-col gap-3 md:flex-row md:gap-4">
            <div className="relative flex-1">
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="စာအုပ်၊ တရားတော်၊ ဆရာတော်အမည် ရှာရန်..."
                className="min-h-[52px] w-full rounded-2xl border border-[#e2c17d]/80 bg-[#fbf5ea] py-3.5 pl-4 pr-20 text-sm leading-6 text-[#302326] outline-none transition placeholder:text-stone-400 focus:border-[#791e30] focus:bg-white focus:ring-4 focus:ring-[#e2c17d]/25"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="absolute right-11 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-stone-400 transition hover:bg-[#f1e4c8] hover:text-[#791e30]"
                  aria-label="ရှာဖွေမှု ရှင်းရန်"
                >
                  ✕
                </button>
              )}
              <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-lg text-[#791e30]">
                🔍
              </span>
            </div>

            <button
              onClick={() => setShowDownloads((value) => !value)}
              className={`min-h-[52px] shrink-0 rounded-2xl px-5 py-3 text-sm font-bold leading-6 transition active:scale-[0.98] ${
                showDownloads
                  ? "bg-gradient-to-r from-[#541522] to-[#791e30] text-white shadow-md shadow-[#541522]/25"
                  : "border border-[#e2c17d]/80 bg-[#faf5eb] text-[#791e30] hover:bg-[#f7ecd4]"
              }`}
            >
              ♧ ကျွန်ုပ်သိမ်းထားသောဖိုင်များ ({downloads.length})
            </button>
          </div>

          <div className="-mx-1 mt-4 flex gap-1.5 overflow-x-auto rounded-2xl bg-[#f7f1e8] p-1.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:mt-5">
            {tabs.map((item) => (
              <button
                key={item.id}
                onClick={() => {
                  setTab(item.id);
                  setShowDownloads(false);
                }}
                className={`min-h-11 shrink-0 rounded-xl px-4 py-2.5 text-[13px] font-bold leading-5 transition active:scale-[0.97] sm:px-5 sm:text-sm ${
                  tab === item.id && !showDownloads
                    ? "bg-gradient-to-r from-[#541522] to-[#791e30] text-white shadow-md shadow-[#541522]/25"
                    : "text-[#704b36] hover:bg-white hover:text-[#791e30]"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {categories.length > 0 && (
            <div className="-mx-1 mt-3 flex gap-2 overflow-x-auto px-1 pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:px-0">
              {["all", ...categories].map((c) => (
                <button
                  key={c}
                  onClick={() => {
                    setCategoryFilter(c);
                    setShowDownloads(false);
                  }}
                  className={`min-h-9 shrink-0 rounded-full px-4 py-2 text-xs font-bold leading-5 transition active:scale-[0.97] ${
                    categoryFilter === c && !showDownloads
                      ? "bg-[#791e30] text-[#f3dfae] shadow-sm shadow-[#541522]/25"
                      : "border border-[#e2c17d]/80 bg-[#fffaf0] text-[#704b36] hover:border-[#e2c17d] hover:bg-[#f7ecd4]"
                  }`}
                >
                  {c === "all" ? "အမျိုးအစား အားလုံး" : c}
                </button>
              ))}
            </div>
          )}

          <p className="mt-3.5 flex items-center gap-2 text-xs font-semibold text-[#987b5b] before:h-1.5 before:w-1.5 before:rounded-full before:bg-[#e2c17d]">
            ရှာဖွေတွေ့ရှိမှု {showDownloads ? downloads.length : visibleCount} ခု
          </p>
        </section>

        {error && (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm leading-6 text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <OwlLoader className="!min-h-[180px]" />
        ) : showDownloads ? (
          <section className="space-y-5">
            <div>
              <p className="flex items-center gap-2 text-[10px] font-bold tracking-[0.28em] text-[#a07c2c] before:h-px before:w-6 before:bg-[#e2c17d]">
                ကျွန်ုပ်၏ ဓမ္မစုစည်းမှု
              </p>
              <h2 className="mt-2 text-2xl font-black leading-9 text-[#541522]">
                ကျွန်ုပ်သိမ်းထားသောဖိုင်များ
              </h2>
              <p className="mt-2 max-w-3xl text-xs leading-6 text-[#987b5b]">
                အော့ဖ်လိုင်း သိမ်းထားသော ဖိုင်များသည် ဤစက်နှင့်
                ဤ browser အတွင်း၌သာ ရှိပြီး သိုလှောင်နေရာ ကန့်သတ်ချက်
                သို့မဟုတ် browser data ရှင်းလင်းမှုကြောင့် ပျောက်သွားနိုင်ပါသည်။
              </p>
            </div>

            {downloads.length === 0 ? (
              <div className="rounded-[1.75rem] border border-dashed border-[#e2c17d] bg-[#fffaf0] px-6 py-12 text-center">
                <div className="text-5xl leading-none text-[#c99b4a]">♧</div>
                <p className="mt-4 text-sm leading-6 text-stone-500">
                  သိမ်းထားသောဖိုင် မရှိသေးပါ။
                </p>
              </div>
            ) : (
              <div className="grid gap-3">
                {downloads.map((item) => (
                  <article
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e2c17d]/55 bg-white p-4 shadow-[0_8px_24px_rgba(84,21,34,0.05)] sm:gap-4"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold leading-5 text-[#a07c2c]">
                        {item.item_type === "book" ? "စာအုပ်" : "တရားတော်"}
                        {cachedUrls[`${item.item_type}-${item.item_id}`] &&
                          " · အော့ဖ်လိုင်း သိမ်းထားပြီး"}
                      </p>
                      <h3 className="mt-1 break-words font-bold leading-7 text-[#541522]">
                        {downloadTitle(item)}
                      </h3>
                      <p className="mt-1 text-xs text-stone-400">
                        {new Date(item.downloaded_at).toLocaleDateString()}
                      </p>
                    </div>

                    <div className="flex w-full gap-2 sm:w-auto">
                      {downloadUrl(item) &&
                        (item.item_type === "book" ? (
                          <button
                            type="button"
                            onClick={() =>
                              openPdf(downloadTitle(item), downloadUrl(item))
                            }
                            className="flex min-h-10 flex-1 items-center justify-center rounded-xl bg-gradient-to-r from-[#541522] to-[#791e30] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:brightness-110 active:scale-[0.98] sm:flex-none"
                          >
                            ဖတ်ရန်
                          </button>
                        ) : (
                          <a
                            href={downloadUrl(item)}
                            target="_blank"
                            rel="noreferrer"
                            className="flex min-h-10 flex-1 items-center justify-center rounded-xl bg-gradient-to-r from-[#541522] to-[#791e30] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:brightness-110 active:scale-[0.98] sm:flex-none"
                          >
                            ဖွင့်ရန် ↗
                          </a>
                        ))}
                      <button
                        onClick={() => removeDownload(item)}
                        className="min-h-10 flex-1 rounded-xl border border-red-200 bg-red-50/60 px-4 py-2 text-xs font-bold text-red-700 transition hover:bg-red-50 active:scale-[0.98] sm:flex-none"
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
              <section className="space-y-4 sm:space-y-5">
                <div className="flex items-end justify-between gap-3 px-0.5">
                  <div>
                    <p className="flex items-center gap-2 text-[10px] font-bold tracking-[0.28em] text-[#a07c2c] before:h-px before:w-6 before:bg-[#e2c17d]">
                      နားဆင်ရန် • ကြည့်ရှုရန် • လေ့လာရန်
                    </p>
                    <h2 className="mt-2 text-[1.45rem] font-black leading-9 text-[#541522] sm:text-2xl md:text-3xl md:leading-10">
                      တရားတော်များနှင့် ဗီဒီယိုများ
                    </h2>
                  </div>
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[#e2c17d]/70 bg-[#fffaf0] text-xl text-[#b98a3e]">♫</span>
                </div>

                <div className="grid gap-4 sm:gap-5 md:grid-cols-2">
                  {filteredMedia.map((item) => (
                    <article
                      key={item.id}
                      className="flex flex-col overflow-hidden rounded-[1.75rem] border border-[#e2c17d]/55 bg-white shadow-[0_10px_30px_rgba(84,21,34,0.07)] transition hover:shadow-[0_16px_38px_rgba(84,21,34,0.12)]"
                    >
                      {coverUrls[`media-${item.id}`] && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={coverUrls[`media-${item.id}`]}
                          alt=""
                          className="aspect-[16/9] w-full object-cover"
                          onError={(e) => { e.currentTarget.style.display = "none"; }}
                        />
                      )}
                      <div className="relative flex items-center gap-3.5 overflow-hidden bg-gradient-to-r from-[#541522] to-[#791e30] p-4 text-white sm:gap-4 sm:p-5">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[#e2c17d]/50 bg-white/10 text-2xl text-[#e2c17d] sm:h-14 sm:w-14">
                          {item.media_type === "audio" ? "♫" : "▷"}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-[10px] font-bold leading-5 tracking-[0.18em] text-[#e2c17d]">
                            {mediaLabel(item)}
                          </p>
                          <h3 className="mt-1 break-words text-[1.05rem] font-bold leading-7 sm:text-lg sm:leading-8">
                            {item.title}
                          </h3>
                          {item.teacher_name && (
                            <p className="mt-0.5 text-xs leading-5 text-rose-100/90">
                              {item.teacher_name}
                            </p>
                          )}
                        </div>
                        {item.media_type === "youtube_live" &&
                          item.content_status !== "ended" &&
                          (item.scheduled_at &&
                          new Date(item.scheduled_at).getTime() > Date.now() ? (
                            <span className="shrink-0 rounded-full bg-[#e2c17d] px-3 py-1 text-[10px] font-black leading-4 text-[#541522]">
                              မကြာမီ
                            </span>
                          ) : (
                            <span className="shrink-0 rounded-full bg-red-600 px-3 py-1 text-[10px] font-black leading-4 shadow-[0_0_0_4px_rgba(220,38,38,0.25)]">
                              LIVE
                            </span>
                          ))}
                      </div>

                      <div className="flex flex-1 flex-col gap-4 p-4 sm:p-5">
                        {item.description && (
                          <p className="line-clamp-4 whitespace-pre-wrap text-sm leading-7 text-stone-600">
                            {item.description}
                          </p>
                        )}

                        {item.scheduled_at && (
                          <p className="rounded-xl bg-[#fbf5ea] px-3.5 py-2.5 text-xs font-bold leading-5 text-[#8a674b]">
                            {item.media_type === "youtube_live" &&
                            new Date(item.scheduled_at).getTime() > Date.now()
                              ? "လာမည့် တိုက်ရိုက်တရားပွဲ - "
                              : "အချိန်ဇယား - "}
                            {new Date(item.scheduled_at).toLocaleString()}
                          </p>
                        )}

                        {renderMediaPlayer(item)}

                        <div className="mt-auto flex flex-wrap gap-2 pt-1">
                          <button
                            onClick={() => playInTop(item)}
                            className="min-h-11 flex-1 rounded-xl bg-[#e2c17d] px-4 py-3 text-[13px] font-bold leading-5 text-[#541522] transition active:scale-[0.98] sm:flex-none"
                          >
                            ▶ အပေါ်မှာဖွင့်ရန်
                          </button>
                          <button
                            onClick={() => openItem(item)}
                            className="min-h-11 flex-1 rounded-xl bg-gradient-to-r from-[#541522] to-[#791e30] px-4 py-3 text-[13px] font-bold leading-5 text-white shadow-md shadow-[#541522]/20 transition hover:brightness-110 active:scale-[0.98] sm:flex-none"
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
                                className="min-h-11 flex-1 rounded-xl border border-[#e2c17d] bg-[#fffaf0] px-4 py-3 text-[13px] font-bold leading-5 text-[#791e30] transition hover:bg-[#f7ecd4] active:scale-[0.98] sm:flex-none"
                              >
                                ဒေါင်းလုဒ် သိမ်းမည်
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
              <section className="space-y-4 sm:space-y-5">
                <div className="flex items-end justify-between gap-3 px-0.5">
                  <div>
                    <p className="flex items-center gap-2 text-[10px] font-bold tracking-[0.28em] text-[#a07c2c] before:h-px before:w-6 before:bg-[#e2c17d]">
                      ဓမ္မဗဟုသုတ
                    </p>
                    <h2 className="mt-2 text-[1.45rem] font-black leading-9 text-[#541522] sm:text-2xl md:text-3xl md:leading-10">
                      ဓမ္မစာအုပ်များ
                    </h2>
                  </div>
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[#e2c17d]/70 bg-[#fffaf0] text-xl text-[#b98a3e]">▤</span>
                </div>

                <div className="grid gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
                  {filteredBooks.map((item) => (
                    <article
                      key={item.id}
                      className="flex flex-col overflow-hidden rounded-[1.75rem] border border-[#e2c17d]/55 bg-white shadow-[0_10px_30px_rgba(84,21,34,0.07)] transition duration-300 hover:-translate-y-1 hover:shadow-[0_18px_40px_rgba(84,21,34,0.14)]"
                    >
                      {coverUrls[`book-${item.id}`] ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={coverUrls[`book-${item.id}`]}
                          alt=""
                          className="aspect-[4/3] w-full object-cover"
                          onError={(e) => { e.currentTarget.style.display = "none"; }}
                        />
                      ) : (
                      <div className="relative flex aspect-[4/3] flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-[#541522] via-[#6d1a2b] to-[#791e30] text-white">
                        <div className="pointer-events-none absolute -right-4 -top-12 select-none text-[150px] leading-none text-[#e2c17d]/10">
                          ☸
                        </div>
                        <div className="relative flex h-20 w-16 items-center justify-center rounded-r-xl border-l-4 border-[#e2c17d] bg-gradient-to-r from-[#f5e6c4] to-[#fff8e8] text-4xl text-[#791e30] shadow-2xl">
                          ▤
                        </div>
                        <span className="relative mt-4 rounded-full border border-[#e2c17d]/50 bg-white/5 px-4 py-1 text-[10px] font-bold leading-5 tracking-[0.18em] text-[#e2c17d]">
                          {item.file_type.toUpperCase()} ဓမ္မစာအုပ်
                        </span>
                      </div>
                      )}

                      <div className="flex flex-1 flex-col gap-3 p-4 sm:p-5">
                        <h3 className="break-words text-[1.05rem] font-bold leading-7 text-[#541522] sm:text-lg sm:leading-8">
                          {item.title}
                        </h3>

                        {(item.author_name || item.teacher_name) && (
                          <p className="text-xs font-semibold leading-5 text-[#a07c2c]">
                            {item.author_name || item.teacher_name}
                          </p>
                        )}

                        {item.description && (
                          <p className="line-clamp-3 whitespace-pre-wrap text-sm leading-7 text-stone-600">
                            {item.description}
                          </p>
                        )}

                        <p className="mt-auto pt-1 text-xs text-[#a28a70]">
                          {new Date(item.created_at).toLocaleDateString()}
                        </p>

                        <button
                          onClick={() => openItem(item)}
                          disabled={!urls[`book-${item.id}`]}
                          className="min-h-12 w-full rounded-xl bg-gradient-to-r from-[#541522] to-[#791e30] px-4 py-3.5 text-sm font-bold leading-6 text-white shadow-md shadow-[#541522]/25 transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          စာအုပ်ဖတ်ရှုမည် ↗
                        </button>

                        {item.download_allowed && (
                          <button
                            onClick={() => saveDownload("book", item.id)}
                            disabled={!urls[`book-${item.id}`]}
                            className="min-h-11 w-full rounded-xl border border-[#e2c17d] bg-[#fffaf0] px-4 py-3 text-sm font-bold leading-6 text-[#791e30] transition hover:bg-[#f7ecd4] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            ဒေါင်းလုဒ် သိမ်းမည်
                          </button>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )}

            {visibleCount === 0 && (
              <div className="rounded-[1.75rem] border border-dashed border-[#e2c17d] bg-[#fffaf0] px-6 py-14 text-center sm:py-16">
                <div className="text-6xl leading-none text-[#c99b4a]">☸</div>
                <h2 className="mt-5 text-2xl font-bold leading-9 text-[#791e30]">
                  ဓမ္မဖိုင် မတွေ့ပါ
                </h2>
                <p className="mt-2 text-sm leading-6 text-stone-500">
                  ရှာဖွေမှု သို့မဟုတ် အမျိုးအစားကို ပြောင်းကြည့်ပါ။
                </p>
              </div>
            )}
          </>
        )}

        </>
        )}

        <footer className="border-t border-[#e2c17d]/50 py-8 text-center">
          <div className="text-2xl leading-none text-[#b98a3e]">❁</div>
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
          className="fixed inset-0 z-50 flex flex-col bg-[#1c050b]/90 p-2.5 backdrop-blur-sm sm:p-4 md:p-6"
          role="dialog"
          aria-modal="true"
        >
          <div className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col overflow-hidden rounded-[1.5rem] bg-[#fffaf0] shadow-2xl ring-1 ring-[#e2c17d]/40">
            <div className="flex items-center justify-between gap-3 bg-gradient-to-r from-[#541522] to-[#791e30] px-4 py-3.5 text-white sm:px-5 sm:py-4">
              <div className="min-w-0">
                <p className="text-[10px] font-bold leading-5 tracking-[0.2em] text-[#e2c17d]">
                  သစ္စာဓမ္မ စာကြည့်တိုက်
                </p>
                <h2 className="truncate font-bold leading-7">{selected.title}</h2>
              </div>

              <button
                onClick={closeViewer}
                className="min-h-10 shrink-0 rounded-xl border border-[#e2c17d]/50 px-4 py-2 text-sm font-bold text-[#f3dfae] transition hover:bg-white/10 active:scale-[0.97]"
              >
                ✕ ပိတ်မည်
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-auto bg-[#f3ead9] p-2.5 sm:p-3 md:p-5">
              {isBook(selected) ? (
                fileUrl(`book-${selected.id}`) ? (
                  <button
                    type="button"
                    onClick={() =>
                      openPdf(selected.title, fileUrl(`book-${selected.id}`))
                    }
                    className="grid min-h-[40vh] w-full place-items-center rounded-xl bg-white shadow-sm ring-1 ring-[#541522]/10 active:scale-[0.99]"
                  >
                    <span className="text-center">
                      <span className="block text-5xl">📚</span>
                      <span className="mt-3 block text-sm font-black text-[#541522]">
                        စာအုပ် ဖတ်ရန် နှိပ်ပါ
                      </span>
                    </span>
                  </button>
                ) : (
                  <p className="rounded-2xl border border-[#e2c17d]/60 bg-white p-8 text-center leading-7 text-stone-600">
                    စာအုပ်ဖိုင်ကို ဖွင့်မရသေးပါ။
                  </p>
                )
              ) : isMedia(selected) ? (
                renderMediaPlayer(selected)
              ) : null}
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t border-[#e2c17d]/50 bg-white p-3 sm:p-4">
              {isMedia(selected) && (
                <button
                  onClick={() => playInTop(selected)}
                  className="min-h-11 flex-1 rounded-xl bg-[#e2c17d] px-5 py-3 text-sm font-bold leading-6 text-[#541522] transition active:scale-[0.98] sm:flex-none"
                >
                  ▶ အပေါ်မှာဖွင့်ရန်
                </button>
              )}
              <button
                onClick={() => shareItem(selected)}
                className="min-h-11 flex-1 rounded-xl border border-[#e2c17d] bg-[#fffaf0] px-5 py-3 text-sm font-bold leading-6 text-[#791e30] transition hover:bg-[#f7ecd4] active:scale-[0.98] sm:flex-none"
              >
                မျှဝေရန်
              </button>
              {isBook(selected) && fileUrl(`book-${selected.id}`) && (
                <a
                  href={fileUrl(`book-${selected.id}`)}
                  target="_blank"
                  rel="noreferrer"
                  className="flex min-h-11 flex-1 items-center justify-center rounded-xl bg-gradient-to-r from-[#541522] to-[#791e30] px-5 py-3 text-sm font-bold leading-6 text-white shadow-md shadow-[#541522]/20 transition hover:brightness-110 active:scale-[0.98] sm:flex-none"
                >
                  သီးခြားဖွင့်ရန် ↗
                </a>
              )}

              {isBook(selected) && selected.download_allowed && (
                <button
                  onClick={() => saveDownload("book", selected.id)}
                  className="min-h-11 flex-1 rounded-xl border border-[#e2c17d] bg-[#fffaf0] px-5 py-3 text-sm font-bold leading-6 text-[#791e30] transition hover:bg-[#f7ecd4] active:scale-[0.98] sm:flex-none"
                >
                  ဒေါင်းလုဒ် သိမ်းမည်
                </button>
              )}

              {isMedia(selected) &&
                selected.download_allowed &&
                selected.file_path &&
                selected.media_type === "audio" && (
                  <button
                    onClick={() => saveDownload("media", selected.id)}
                    className="min-h-11 flex-1 rounded-xl border border-[#e2c17d] bg-[#fffaf0] px-5 py-3 text-sm font-bold leading-6 text-[#791e30] transition hover:bg-[#f7ecd4] active:scale-[0.98] sm:flex-none"
                  >
                    ဒေါင်းလုဒ် သိမ်းမည်
                  </button>
                )}
            </div>
          </div>
        </div>
      )}

      {pdfViewer && (
        <PdfViewer
          key={pdfViewer.url}
          title={pdfViewer.title}
          url={pdfViewer.url}
          minimized={pdfMinimized}
          onMinimize={() => setPdfMinimized(true)}
          onPageChange={handlePdfPage}
          onClose={() => { setPdfViewer(null); setPdfMinimized(false); }}
        />
      )}
    </main>
  );
}
