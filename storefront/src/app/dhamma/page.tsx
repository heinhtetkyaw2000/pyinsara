"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useRouter } from "next/navigation";

type DhammaFile = {
  id: string;
  title: string;
  description: string | null;
  file_path: string;
  file_type: "pdf" | "mp3" | "epub";
  created_at: string;
};

export default function DhammaPage() {
  const router = useRouter();
  const [files, setFiles] = useState<DhammaFile[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [selected, setSelected] = useState<DhammaFile | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
      const { data: auth } = await supabase.auth.getUser();

      if (!auth.user) {
        router.replace("/login");
        return;
      }

      const { data, error } = await supabase
        .from("community_books")
        .select("id,title,description,file_path,file_type,created_at")
        .eq("is_active", true)
        .order("created_at", { ascending: false });

      if (error) {
        setError(error.message);
        setLoading(false);
        return;
      }

      const rows = (data || []) as DhammaFile[];
      setFiles(rows);

      const signed = await Promise.all(
        rows.map(async (file) => {
          const { data } = await supabase.storage
            .from("community-books")
            .createSignedUrl(file.file_path, 3600);
          return data?.signedUrl
            ? [file.id, data.signedUrl] as const
            : null;
        })
      );

      setUrls(Object.fromEntries(signed.filter(Boolean) as [string, string][]));
      setLoading(false);
    }

    load();
  }, [router]);

  const filtered = files.filter((file) => {
    const matchType = filter === "all" || file.file_type === filter;
    const matchSearch =
      file.title.toLowerCase().includes(search.toLowerCase()) ||
      (file.description || "").toLowerCase().includes(search.toLowerCase());
    return matchType && matchSearch;
  });

  const audio = filtered.filter((file) => file.file_type === "mp3");
  const books = filtered.filter((file) => file.file_type !== "mp3");

  return (
    <main className="min-h-screen bg-[#f7f3eb] text-[#34231e]">
      <section className="relative overflow-hidden bg-gradient-to-br from-[#30050c] via-[#710e1d] to-[#a32632] px-5 py-16 text-white md:py-24">
        <div className="absolute -right-10 -top-16 text-[260px] text-amber-200/10">☸</div>
        <div className="relative mx-auto max-w-6xl">
          <div className="flex items-center gap-3 text-xs font-bold tracking-[0.35em] text-amber-300">
            <span className="h-px w-10 bg-amber-300" />
            PYINSARA DHAMMA LIBRARY
          </div>
          <div className="mt-9 text-5xl text-amber-300">❀</div>
          <h1 className="mt-4 text-4xl font-black tracking-wide md:text-6xl">
            သစ္စာဓမ္မ
          </h1>
          <p className="mt-5 max-w-xl text-sm leading-8 text-rose-100 md:text-base">
            စိတ်နှလုံးအေးချမ်းစေရန် တရားတော်များကို နားဆင်လေ့လာပြီး
            ဓမ္မစာပေများကို ဖတ်ရှုနိုင်သော Pyinsara ဓမ္မစာကြည့်တိုက်။
          </p>
          <div className="mt-9 flex flex-wrap gap-3">
            <span className="rounded-full border border-amber-300/40 bg-white/10 px-5 py-2 text-sm text-amber-100">♫ တရားတော်များ</span>
            <span className="rounded-full border border-amber-300/40 bg-white/10 px-5 py-2 text-sm text-amber-100">▤ ဓမ္မစာအုပ်များ</span>
          </div>
          <div className="mt-12 h-px bg-gradient-to-r from-transparent via-amber-300/60 to-transparent" />
          <div className="mt-5 flex items-center justify-between text-xs text-amber-200/80">
            <span>ဓမ္မကို လေ့လာခြင်းသည် စိတ်၏အလင်းရောင်</span>
            <span>❁ ❁ ❁</span>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl space-y-10 px-4 py-10 md:px-8">
        <section className="rounded-3xl border border-[#e5d5b5] bg-white p-5 shadow-[0_12px_40px_rgba(75,30,15,0.06)] md:p-7">
          <div className="flex flex-col gap-4 lg:flex-row">
            <div className="relative flex-1">
              <span className="absolute left-4 top-3 text-lg text-amber-700">⌕</span>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="တရားတော်၊ စာအုပ်အမည် ရှာဖွေရန်..."
                className="w-full rounded-2xl border border-[#eadfce] bg-[#fcfaf6] py-3.5 pl-12 pr-4 text-sm outline-none transition focus:border-amber-600 focus:ring-2 focus:ring-amber-100"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {[
                ["all", "အားလုံး"],
                ["mp3", "♫ MP3"],
                ["pdf", "▤ PDF"],
                ["epub", "စာအုပ်"],
              ].map(([value, label]) => (
                <button
                  key={value}
                  onClick={() => setFilter(value)}
                  className={`rounded-xl px-5 py-3 text-sm font-bold transition ${
                    filter === value
                      ? "bg-[#710e1d] text-white shadow-lg shadow-red-950/15"
                      : "bg-[#f7f1e7] text-[#704b36] hover:bg-amber-100"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-5 flex flex-wrap gap-5 text-xs text-[#987b5b]">
            <span>♫ အသံဖိုင် {files.filter(f => f.file_type === "mp3").length} ခု</span>
            <span>▤ စာအုပ် {files.filter(f => f.file_type !== "mp3").length} အုပ်</span>
          </div>
        </section>

        {error && <p className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}

        {loading ? (
          <div className="rounded-3xl bg-white p-16 text-center text-[#987b5b]">
            <div className="animate-pulse text-5xl text-amber-500">❀</div>
            <p className="mt-4">ဓမ္မစာကြည့်တိုက်ကို ဖွင့်နေပါသည်...</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-amber-300 bg-white px-6 py-16 text-center">
            <div className="text-6xl text-amber-500">☸</div>
            <h2 className="mt-5 text-2xl font-bold text-[#710e1d]">ဓမ္မဖိုင် မရှိသေးပါ</h2>
            <p className="mt-3 text-sm text-gray-500">Admin မှ ဖိုင်တင်ပြီးပါက ဒီနေရာတွင် ပေါ်လာပါမယ်။</p>
          </div>
        ) : (
          <>
            {audio.length > 0 && (
              <section className="space-y-5">
                <div className="flex items-end justify-between">
                  <div>
                    <p className="text-[10px] font-bold tracking-[0.3em] text-amber-700">LISTEN & REFLECT</p>
                    <h2 className="mt-2 text-2xl font-black text-[#650b18] md:text-3xl">တရားတော်များ နားဆင်ရန်</h2>
                  </div>
                  <span className="text-2xl text-amber-600">♫</span>
                </div>
                <div className="grid gap-5 md:grid-cols-2">
                  {audio.map((file) => (
                    <article key={file.id} className="overflow-hidden rounded-3xl border border-[#e6d5b5] bg-white shadow-[0_10px_30px_rgba(60,20,10,0.06)]">
                      <div className="flex items-center gap-4 bg-gradient-to-r from-[#4a0710] to-[#851525] p-5 text-white">
                        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-amber-300/40 bg-white/10 text-3xl text-amber-300">♫</div>
                        <div className="min-w-0">
                          <p className="text-[10px] font-bold tracking-[0.25em] text-amber-300">DHAMMA AUDIO</p>
                          <h3 className="mt-2 break-words text-lg font-bold">{file.title}</h3>
                        </div>
                      </div>
                      <div className="space-y-4 p-5">
                        {file.description && <p className="whitespace-pre-wrap text-sm leading-7 text-gray-600">{file.description}</p>}
                        {urls[file.id] ? (
                          <audio controls preload="none" src={urls[file.id]} className="w-full" />
                        ) : (
                          <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">အသံဖိုင်ကို ယခုဖွင့်မရသေးပါ။</p>
                        )}
                        <p className="text-xs text-[#a28a70]">{new Date(file.created_at).toLocaleDateString()}</p>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )}

            {books.length > 0 && (
              <section className="space-y-5">
                <div className="flex items-end justify-between">
                  <div>
                    <p className="text-[10px] font-bold tracking-[0.3em] text-amber-700">DHAMMA KNOWLEDGE</p>
                    <h2 className="mt-2 text-2xl font-black text-[#650b18] md:text-3xl">ဓမ္မစာပေများ ဖတ်ရှုရန်</h2>
                  </div>
                  <span className="text-2xl text-amber-600">▤</span>
                </div>
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {books.map((file) => (
                    <article key={file.id} className="group overflow-hidden rounded-3xl border border-[#e6d5b5] bg-white shadow-[0_10px_30px_rgba(60,20,10,0.06)] transition duration-300 hover:-translate-y-1 hover:shadow-xl">
                      <div className="relative flex h-48 flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-[#35060d] via-[#71101e] to-[#9c2935] text-white">
                        <div className="absolute -right-4 -top-10 text-[150px] text-amber-200/10">☸</div>
                        <div className="relative flex h-20 w-16 items-center justify-center rounded-r-xl border-l-4 border-amber-300 bg-gradient-to-r from-[#f5e6c4] to-[#fff8e8] text-4xl text-[#7b1720] shadow-2xl">▤</div>
                        <span className="relative mt-4 rounded-full border border-amber-300/40 px-4 py-1 text-[10px] font-bold tracking-[0.2em] text-amber-200">{file.file_type.toUpperCase()} DHAMMA BOOK</span>
                      </div>
                      <div className="space-y-4 p-5">
                        <h3 className="break-words text-lg font-bold leading-7 text-[#650b18]">{file.title}</h3>
                        {file.description && <p className="line-clamp-3 whitespace-pre-wrap text-sm leading-6 text-gray-600">{file.description}</p>}
                        <p className="text-xs text-[#a28a70]">{new Date(file.created_at).toLocaleDateString()}</p>
                        <button
                          onClick={() => setSelected(file)}
                          disabled={!urls[file.id]}
                          className="w-full rounded-xl bg-gradient-to-r from-[#650b18] to-[#9b1b2b] px-4 py-3.5 text-sm font-bold text-white shadow-lg shadow-red-950/10 transition hover:brightness-110 disabled:opacity-50"
                        >
                          စာအုပ်ဖတ်ရှုမည် ↗
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )}
          </>
        )}

        <footer className="border-t border-[#e5d5b5] py-8 text-center">
          <div className="text-2xl text-amber-600">❁</div>
          <p className="mt-2 text-xs font-bold tracking-[0.25em] text-[#8a674b]">PYINSARA • သစ္စာဓမ္မ</p>
          <p className="mt-2 text-xs text-[#ad967a]">တရားဓမ္မဖြင့် စိတ်အေးချမ်းကြပါစေ</p>
        </footer>
      </div>

      {selected && urls[selected.id] && (
        <div className="fixed inset-0 z-50 flex flex-col bg-black/85 p-3 md:p-6" role="dialog" aria-modal="true">
          <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between gap-3 bg-[#4a0710] px-5 py-4 text-white">
              <div className="min-w-0">
                <p className="text-[10px] font-bold tracking-widest text-amber-300">သစ္စာဓမ္မ စာကြည့်တိုက်</p>
                <h2 className="truncate font-bold">{selected.title}</h2>
              </div>
              <button onClick={() => setSelected(null)} className="shrink-0 rounded-xl border border-amber-300/40 px-4 py-2 text-sm font-bold text-amber-100 hover:bg-white/10">✕ ပိတ်မည်</button>
            </div>
            <iframe src={urls[selected.id]} title={selected.title} className="min-h-0 w-full flex-1 bg-gray-100" />
            <div className="flex justify-end border-t p-3">
              <a href={urls[selected.id]} target="_blank" rel="noreferrer" className="rounded-xl bg-[#710e1d] px-5 py-3 text-sm font-bold text-white">သီးခြားဖွင့်ရန် ↗</a>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
