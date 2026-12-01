"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type Book = {
  id: string;
  title: string;
  description: string | null;
  cover_path: string | null;
  file_path: string;
  file_type: "pdf" | "mp3" | "epub";
  is_active: boolean;
  created_at: string;
};

export default function DhammaAdminPage() {
  const [books, setBooks] = useState<Book[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [admin, setAdmin] = useState(false);
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [edits, setEdits] = useState<Record<string, { title: string; description: string }>>({});

  const loadBooks = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("community_books")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      setMessage(error.message);
      setLoading(false);
      return;
    }

    const rows = (data || []) as Book[];
    setBooks(rows);

    const next: Record<string, { title: string; description: string }> = {};
    rows.forEach(b => {
      next[b.id] = { title: b.title, description: b.description || "" };
    });
    setEdits(next);

    const results = await Promise.all(rows.filter(b => b.is_active).map(async b => {
      const { data: signed } = await supabase.storage
        .from("community-books")
        .createSignedUrl(b.file_path, 3600);
      return signed?.signedUrl ? [b.id, signed.signedUrl] as const : null;
    }));
    setUrls(Object.fromEntries(results.filter(Boolean) as [string, string][]));
    setLoading(false);
  }, []);

  useEffect(() => {
    let alive = true;
    async function check() {
      const { data: userData } = await supabase.auth.getUser();
      if (!alive) return;
      if (!userData.user) {
        setMessage("Admin Login အရင်ဝင်ပါ။");
        setLoading(false);
        return;
      }
      const { data, error } = await supabase.rpc("is_admin");
      if (!alive) return;
      if (error || !data) {
        setMessage("Admin ခွင့်ပြုချက် မရှိပါ။");
        setLoading(false);
        return;
      }
      setAdmin(true);
      await loadBooks();
    }
    check();
    return () => { alive = false; };
  }, [loadBooks]);

  async function uploadBook(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!title.trim() || !file) {
      setMessage("ခေါင်းစဉ်နဲ့ ဖိုင်ကို ရွေးပေးပါ။");
      return;
    }

    const ext = file.name.split(".").pop()?.toLowerCase();
    const type = ext === "mp3" ? "mp3" : ext === "pdf" ? "pdf" : "";
    if (!type) {
      setMessage("PDF သို့မဟုတ် MP3 ဖိုင်သာ တင်နိုင်ပါတယ်။");
      return;
    }
    if (file.size > 50 * 1024 * 1024) {
      setMessage("ဖိုင်အရွယ်အစား 50MB ထက် မကျော်ရပါ။");
      return;
    }

    setBusy(true);
    setMessage("");
    const path = `${Date.now()}_${crypto.randomUUID()}_${file.name.replace(/[^\w.-]+/g, "_")}`;

    const { error: uploadError } = await supabase.storage
      .from("community-books")
      .upload(path, file, {
        contentType: file.type || (type === "mp3" ? "audio/mpeg" : "application/pdf"),
      });

    if (uploadError) {
      setMessage("ဖိုင်တင်မရပါ။ " + uploadError.message);
      setBusy(false);
      return;
    }

    const { error: insertError } = await supabase.from("community_books").insert({
      title: title.trim(),
      description: description.trim() || null,
      file_path: path,
      file_type: type,
      is_active: true,
    });

    if (insertError) {
      await supabase.storage.from("community-books").remove([path]);
      setMessage("စာရင်းသွင်းမရပါ။ " + insertError.message);
    } else {
      setMessage("သစ္စာဓမ္မဖိုင် တင်ပြီးပါပြီ။");
      setTitle("");
      setDescription("");
      setFile(null);
      const input = document.getElementById("dhamma-file") as HTMLInputElement | null;
      if (input) input.value = "";
      await loadBooks();
    }
    setBusy(false);
  }

  async function saveBook(book: Book) {
    const edit = edits[book.id];
    if (!edit?.title.trim()) {
      setMessage("ခေါင်းစဉ် ဖြည့်ပေးပါ။");
      return;
    }
    setBusy(true);
    const { error } = await supabase.from("community_books").update({
      title: edit.title.trim(),
      description: edit.description.trim() || null,
    }).eq("id", book.id);
    setMessage(error ? error.message : "ပြင်ဆင်ပြီးပါပြီ။");
    if (!error) await loadBooks();
    setBusy(false);
  }

  async function toggleActive(book: Book) {
    setBusy(true);
    const { error } = await supabase.from("community_books")
      .update({ is_active: !book.is_active }).eq("id", book.id);
    setMessage(error ? error.message : "ပြသမှု အခြေအနေ ပြောင်းပြီးပါပြီ။");
    if (!error) await loadBooks();
    setBusy(false);
  }

  async function deleteBook(book: Book) {
    if (!window.confirm(`"${book.title}" ကို အပြီးဖျက်မှာ သေချာပါသလား။`)) return;
    setBusy(true);
    const { error } = await supabase.from("community_books").delete().eq("id", book.id);
    if (error) {
      setMessage(error.message);
    } else {
      const { error: fileError } = await supabase.storage
        .from("community-books").remove([book.file_path]);
      setMessage(fileError
        ? "စာရင်းဖျက်ပြီးပါပြီ။ Storage ဖိုင်ဖျက်ရာမှာ ပြဿနာရှိပါတယ်။ " + fileError.message
        : "ဖိုင်ကို ဖျက်ပြီးပါပြီ။");
      await loadBooks();
    }
    setBusy(false);
  }

  const visibleBooks = books.filter(b => {
    const matchesType = filter === "all" || b.file_type === filter;
    const matchesSearch = b.title.toLowerCase().includes(search.toLowerCase());
    return matchesType && matchesSearch;
  });

  const activeCount = books.filter(b => b.is_active).length;
  const mp3Count = books.filter(b => b.file_type === "mp3").length;
  const pdfCount = books.filter(b => b.file_type === "pdf").length;

  if (!admin && !loading) {
    return (
      <main className="min-h-screen bg-[#f8f5ef] p-5">
        <div className="mx-auto mt-16 max-w-lg rounded-3xl border border-amber-200 bg-white p-8 text-center shadow-xl">
          <div className="text-5xl">☸</div>
          <h1 className="mt-4 text-2xl font-bold text-red-950">သစ္စာဓမ္မ</h1>
          <p className="mt-3 text-gray-600">{message || "Admin ခွင့်ပြုချက် လိုအပ်ပါတယ်။"}</p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#f7f3eb] text-[#33251e]">
      <div className="relative overflow-hidden bg-gradient-to-br from-[#4b0710] via-[#780e1c] to-[#31050b] px-5 py-10 text-white md:px-10 md:py-14">
        <div className="pointer-events-none absolute -right-10 -top-20 text-[240px] text-amber-300/10">☸</div>
        <div className="relative mx-auto max-w-6xl">
          <p className="text-xs font-bold tracking-[0.35em] text-amber-300">PYINSARA • DHAMMA LIBRARY</p>
          <div className="mt-5 flex flex-wrap items-end justify-between gap-5">
            <div>
              <div className="mb-3 text-4xl text-amber-300">❁</div>
              <h1 className="text-3xl font-black tracking-wide md:text-5xl">သစ္စာဓမ္မ</h1>
              <p className="mt-3 max-w-xl text-sm leading-7 text-rose-100 md:text-base">
                တရားတော်များနှင့် ဓမ္မစာပေများကို စနစ်တကျ စုစည်းမျှဝေရာနေရာ
              </p>
            </div>
            <div className="rounded-2xl border border-amber-300/40 bg-white/10 px-5 py-3 text-sm text-amber-100 backdrop-blur">
              ✦ Admin Library Management
            </div>
          </div>
          <div className="mt-8 h-px bg-gradient-to-r from-transparent via-amber-300/70 to-transparent" />
        </div>
      </div>

      <div className="mx-auto max-w-6xl space-y-7 px-4 py-7 md:px-8 md:py-10">
        {message && (
          <div role="status" className="rounded-2xl border border-amber-300 bg-amber-50 px-5 py-4 text-sm text-[#694719] shadow-sm">
            {message}
          </div>
        )}

        <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[
            { label: "စုစုပေါင်းဖိုင်", value: books.length, icon: "▤" },
            { label: "အသုံးပြုသူမြင်နိုင်", value: activeCount, icon: "◉" },
            { label: "MP3 တရားတော်", value: mp3Count, icon: "♫" },
            { label: "PDF စာအုပ်", value: pdfCount, icon: "▧" },
          ].map(item => (
            <div key={item.label} className="rounded-2xl border border-[#e7d7b7] bg-white p-4 shadow-sm md:p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-gray-500">{item.label}</span>
                <span className="text-xl text-amber-600">{item.icon}</span>
              </div>
              <p className="mt-3 text-3xl font-black text-[#700d1b]">{item.value}</p>
            </div>
          ))}
        </section>

        <section className="overflow-hidden rounded-3xl border border-[#e4d2ac] bg-white shadow-[0_12px_40px_rgba(75,7,16,0.07)]">
          <div className="bg-gradient-to-r from-[#650b18] to-[#8d1825] px-6 py-5 text-white">
            <p className="text-xs font-bold tracking-[0.2em] text-amber-300">ADD NEW CONTENT</p>
            <h2 className="mt-1 text-xl font-bold md:text-2xl">✦ ဓမ္မဖိုင်အသစ် တင်ရန်</h2>
            <p className="mt-1 text-sm text-rose-100">ခေါင်းစဉ်ကို ကိုယ်တိုင်ပေးပြီး MP3 သို့မဟုတ် PDF တင်နိုင်ပါတယ်။</p>
          </div>

          <form onSubmit={uploadBook} className="grid gap-5 p-5 md:grid-cols-2 md:p-7">
            <div className="space-y-4">
              <label className="block text-sm font-bold text-[#5b1820]">
                ဖိုင်ခေါင်းစဉ်
                <input
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  placeholder="ဥပမာ - ဓမ္မတရားတော် အပိုင်း (၁)"
                  required
                  className="mt-2 w-full rounded-xl border border-[#e6d9c3] bg-[#fdfbf7] px-4 py-3 font-normal outline-none transition focus:border-amber-500 focus:ring-2 focus:ring-amber-100"
                />
              </label>
              <label className="block text-sm font-bold text-[#5b1820]">
                အကြောင်းအရာ / ဖော်ပြချက်
                <textarea
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  rows={4}
                  placeholder="တရားတော်အကြောင်း အကျဉ်းချုပ် ရေးနိုင်ပါတယ်..."
                  className="mt-2 w-full resize-y rounded-xl border border-[#e6d9c3] bg-[#fdfbf7] px-4 py-3 font-normal outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-100"
                />
              </label>
            </div>

            <div className="flex flex-col">
              <label className="flex min-h-48 flex-1 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-amber-400 bg-[#fcf8ef] p-5 text-center transition hover:bg-amber-50">
                <span className="text-4xl text-[#8a1725]">⇧</span>
                <span className="mt-3 font-bold text-[#68101b]">ဖိုင်ရွေးချယ်ရန်</span>
                <span className="mt-1 text-xs text-gray-500">PDF / MP3 • အများဆုံး 50MB</span>
                <span className="mt-3 max-w-full break-all rounded-lg bg-white px-3 py-2 text-xs text-gray-600 shadow-sm">
                  {file ? file.name : "ဖိုင်မရွေးရသေးပါ"}
                </span>
                <input
                  id="dhamma-file"
                  type="file"
                  accept=".pdf,.mp3,audio/mpeg,application/pdf"
                  onChange={e => setFile(e.target.files?.[0] || null)}
                  className="hidden"
                  required
                />
              </label>
              <button
                type="submit"
                disabled={busy}
                className="mt-4 rounded-xl bg-gradient-to-r from-[#700d1b] to-[#9b1b2b] px-5 py-4 font-bold text-white shadow-lg shadow-red-950/15 transition hover:brightness-110 disabled:opacity-50"
              >
                {busy ? "တင်နေပါသည်..." : "＋  ဖိုင်တင်မည်"}
              </button>
            </div>
          </form>
        </section>

        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-bold tracking-[0.2em] text-amber-700">YOUR COLLECTION</p>
              <h2 className="mt-1 text-2xl font-black text-[#5c0b16]">တင်ထားသော ဓမ္မဖိုင်များ</h2>
            </div>
            <button
              onClick={loadBooks}
              disabled={loading || busy}
              className="rounded-xl border border-amber-300 bg-white px-4 py-2 text-sm font-bold text-[#71101d] shadow-sm hover:bg-amber-50 disabled:opacity-50"
            >
              ↻ ပြန်စစ်မည်
            </button>
          </div>

          <div className="flex flex-col gap-3 rounded-2xl border border-[#e7d7b7] bg-white p-4 shadow-sm sm:flex-row">
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="ဖိုင်ခေါင်းစဉ် ရှာရန်..."
              className="min-w-0 flex-1 rounded-xl border border-gray-200 bg-[#fdfbf7] px-4 py-3 text-sm outline-none focus:border-amber-500"
            />
            <div className="flex flex-wrap gap-2">
              {[
                ["all", "အားလုံး"],
                ["mp3", "♫ MP3"],
                ["pdf", "▧ PDF"],
                ["epub", "စာအုပ်"],
              ].map(([value, label]) => (
                <button
                  key={value}
                  onClick={() => setFilter(value)}
                  className={`rounded-xl px-4 py-2 text-sm font-bold transition ${
                    filter === value
                      ? "bg-[#710f1d] text-white shadow"
                      : "bg-[#f5efe4] text-[#6a3c30] hover:bg-amber-100"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="rounded-2xl bg-white p-12 text-center text-gray-500">ဖိုင်များ ဖတ်နေပါသည်...</div>
          ) : visibleBooks.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-amber-300 bg-white p-12 text-center">
              <div className="text-4xl text-amber-500">❁</div>
              <p className="mt-3 font-bold text-[#68101b]">ဖိုင် မတွေ့သေးပါ။</p>
              <p className="mt-1 text-sm text-gray-500">ဖိုင်အသစ်တင်ပါ သို့မဟုတ် ရှာဖွေမှုကို ပြောင်းပါ။</p>
            </div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {visibleBooks.map(book => (
                <article key={book.id} className="overflow-hidden rounded-2xl border border-[#e7d7b7] bg-white shadow-sm transition hover:shadow-lg">
                  <div className="flex items-center justify-between gap-3 bg-gradient-to-r from-[#fbf6eb] to-white px-5 py-4">
                    <div className="flex items-center gap-3">
                      <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#700d1b] text-xl text-amber-300 shadow">
                        {book.file_type === "mp3" ? "♫" : "▤"}
                      </div>
                      <div>
                        <p className="font-bold text-[#5d0b16]">{book.file_type.toUpperCase()} ဖိုင်</p>
                        <p className="text-xs text-gray-500">{new Date(book.created_at).toLocaleDateString()}</p>
                      </div>
                    </div>
                    <span className={`rounded-full px-3 py-1 text-xs font-bold ${
                      book.is_active ? "bg-green-50 text-green-700" : "bg-gray-100 text-gray-500"
                    }`}>
                      {book.is_active ? "● ပြသထားသည်" : "○ ဖျောက်ထားသည်"}
                    </span>
                  </div>

                  <div className="space-y-4 p-5">
                    <label className="block text-sm font-bold text-gray-700">
                      ခေါင်းစဉ်
                      <input
                        value={edits[book.id]?.title ?? book.title}
                        onChange={e => setEdits(prev => ({
                          ...prev,
                          [book.id]: {
                            title: e.target.value,
                            description: prev[book.id]?.description ?? book.description ?? "",
                          },
                        }))}
                        className="mt-1 w-full rounded-xl border border-gray-200 bg-[#fdfbf7] px-3 py-2.5 font-normal outline-none focus:border-amber-500"
                      />
                    </label>

                    <label className="block text-sm font-bold text-gray-700">
                      ဖော်ပြချက်
                      <textarea
                        value={edits[book.id]?.description ?? book.description ?? ""}
                        onChange={e => setEdits(prev => ({
                          ...prev,
                          [book.id]: {
                            title: prev[book.id]?.title ?? book.title,
                            description: e.target.value,
                          },
                        }))}
                        rows={2}
                        className="mt-1 w-full rounded-xl border border-gray-200 bg-[#fdfbf7] px-3 py-2.5 font-normal outline-none focus:border-amber-500"
                      />
                    </label>

                    {book.is_active && urls[book.id] && (
                      book.file_type === "mp3" ? (
                        <audio controls preload="none" src={urls[book.id]} className="w-full" />
                      ) : (
                        <a href={urls[book.id]} target="_blank" rel="noreferrer"
                          className="inline-flex items-center gap-2 rounded-xl bg-amber-50 px-4 py-2 text-sm font-bold text-[#72101d] hover:bg-amber-100">
                          ▧ PDF ဖွင့်ကြည့်ရန် ↗
                        </a>
                      )
                    )}

                    <div className="grid grid-cols-2 gap-2">
                      <button onClick={() => saveBook(book)} disabled={busy}
                        className="rounded-xl bg-[#710f1d] px-3 py-3 text-sm font-bold text-white hover:bg-[#8a1725] disabled:opacity-50">
                        သိမ်းမည်
                      </button>
                      <button onClick={() => toggleActive(book)} disabled={busy}
                        className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-3 text-sm font-bold text-[#71101d] hover:bg-amber-100 disabled:opacity-50">
                        {book.is_active ? "ဖျောက်ထားမည်" : "ပြန်ပြသမည်"}
                      </button>
                    </div>
                    <button onClick={() => deleteBook(book)} disabled={busy}
                      className="w-full rounded-xl border border-red-200 px-3 py-2.5 text-sm font-bold text-red-700 hover:bg-red-50 disabled:opacity-50">
                      ဖိုင်ဖျက်မည်
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <footer className="pb-5 pt-2 text-center text-xs text-[#987d5c]">
          ❁ PYINSARA DHAMMA LIBRARY ❁
        </footer>
      </div>
    </main>
  );
}
