"use client";

import OwlLoader from "@/components/owl-loader";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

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
  is_active: boolean;
  content_status: string;
  scheduled_at: string | null;
  sort_order: number;
};

type Book = {
  id: string;
  title: string;
  author_name: string | null;
  teacher_name: string | null;
  category: string | null;
  file_type: string;
  file_path: string;
  is_active: boolean | null;
  download_allowed: boolean;
  sort_order: number;
};

type Tab = "media" | "books";

export default function AdminDhammaPage() {
  const [tab, setTab] = useState<Tab>("media");
  const [media, setMedia] = useState<Media[]>([]);
  const [books, setBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [teacher, setTeacher] = useState("");
  const [mediaType, setMediaType] = useState("video");
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState("");
  const [downloadAllowed, setDownloadAllowed] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");

    const [mediaResult, bookResult] = await Promise.all([
      supabase.from("dhamma_media").select("*").order("sort_order"),
      supabase.from("community_books").select("*").order("sort_order"),
    ]);

    if (mediaResult.error) setError(mediaResult.error.message);
    else setMedia(mediaResult.data || []);

    if (bookResult.error) setError(bookResult.error.message);
    else setBooks(bookResult.data || []);

    setLoading(false);
  }, []);

  useEffect(() => {
    const refreshFromRealtime = () => { void loadData(); };
    window.addEventListener("pyinsara:data-changed", refreshFromRealtime);
    return () => window.removeEventListener("pyinsara:data-changed", refreshFromRealtime);
  }, [loadData]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    return () => {
      if (filePreview) URL.revokeObjectURL(filePreview);
    };
  }, [filePreview]);

  const chooseFile = (selected: File | undefined) => {
    if (!selected) return;

    if (tab === "books" && selected.type !== "application/pdf") {
      setError("PDF ဖိုင်သာ တင်နိုင်ပါတယ်။");
      return;
    }

    if (tab === "media" &&
        !selected.type.startsWith("audio/") &&
        !selected.type.startsWith("video/")) {
      setError("Audio သို့မဟုတ် Video ဖိုင်သာ ရွေးချယ်ပါ။");
      return;
    }

    if (selected.size > 100 * 1024 * 1024) {
      setError("ဖိုင်အရွယ်အစား 100MB ထက် မကျော်ရပါ။");
      return;
    }

    setError("");
    setFile(selected);
    setFilePreview(URL.createObjectURL(selected));
  };

  const clearSelectedFile = () => {
    setFile(null);
    setFilePreview("");
  };

  const saveMedia = async () => {
    if (!title.trim()) {
      setError("ခေါင်းစဉ် ထည့်ပေးပါ။");
      return;
    }
    if (!file && !youtubeUrl.trim()) {
      setError("Media ဖိုင် သို့မဟုတ် YouTube URL ထည့်ပေးပါ။");
      return;
    }

    setSaving(true);
    setError("");
    setNotice("");

    let filePath: string | null = null;
    if (file) {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-");
      filePath = `media/${crypto.randomUUID()}-${safeName}`;
      const { error: uploadError } = await supabase.storage
        .from("dhamma-media")
        .upload(filePath, file);

      if (uploadError) {
        setError(uploadError.message);
        setSaving(false);
        return;
      }
    }

    const { error: insertError } = await supabase.from("dhamma_media").insert({
      title: title.trim(),
      description: description.trim() || null,
      category: category.trim() || null,
      teacher_name: teacher.trim() || null,
      media_type: mediaType,
      file_path: filePath,
      youtube_url: youtubeUrl.trim() || null,
      download_allowed: downloadAllowed,
      is_active: true,
      content_status: "published",
      sort_order: media.length + 1,
    });

    if (insertError) {
      if (filePath) await supabase.storage.from("dhamma-media").remove([filePath]);
      setError(insertError.message);
    } else {
      setTitle("");
      setDescription("");
      setCategory("");
      setTeacher("");
      setYoutubeUrl("");
      setFile(null);
      setFilePreview("");
      setDownloadAllowed(false);
      setNotice("Dhamma Media ထည့်ပြီးပါပြီ။");
      await loadData();
    }
    setSaving(false);
  };

  const updateMedia = async (id: string, values: Partial<Media>) => {
    setError("");
    const { error: updateError } = await supabase
      .from("dhamma_media")
      .update({ ...values, updated_at: new Date().toISOString() })
      .eq("id", id);

    if (updateError) setError(updateError.message);
    else await loadData();
  };

  const deleteMedia = async (item: Media) => {
    if (!window.confirm(`「${item.title}」ကို ဖျက်မှာ သေချာပါသလား။`)) return;
    setSaving(true);
    const { error: deleteError } = await supabase
      .from("dhamma_media")
      .delete()
      .eq("id", item.id);

    if (deleteError) setError(deleteError.message);
    else {
      if (item.file_path) {
        await supabase.storage.from("dhamma-media").remove([item.file_path]);
      }
      setNotice("Media ဖျက်ပြီးပါပြီ။");
      await loadData();
    }
    setSaving(false);
  };

  const saveBook = async () => {
    if (!title.trim() || !file) {
      setError("စာအုပ်အမည်နဲ့ PDF ဖိုင် ထည့်ပေးပါ။");
      return;
    }
    if (file.type !== "application/pdf") {
      setError("PDF ဖိုင်သာ တင်နိုင်ပါတယ်။");
      return;
    }

    setSaving(true);
    setError("");
    const path = `books/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "-")}`;

    const { error: uploadError } = await supabase.storage
      .from("community-books")
      .upload(path, file);

    if (uploadError) {
      setError(uploadError.message);
      setSaving(false);
      return;
    }

    const { error: insertError } = await supabase.from("community_books").insert({
      title: title.trim(),
      description: description.trim() || null,
      category: category.trim() || null,
      author_name: teacher.trim() || null,
      file_path: path,
      file_type: "pdf",
      is_active: true,
      download_allowed: downloadAllowed,
      sort_order: books.length + 1,
    });

    if (insertError) {
      await supabase.storage.from("community-books").remove([path]);
      setError(insertError.message);
    } else {
      setTitle("");
      setDescription("");
      setCategory("");
      setTeacher("");
      setFile(null);
      setFilePreview("");
      setDownloadAllowed(false);
      setNotice("စာအုပ် PDF တင်ပြီးပါပြီ။");
      await loadData();
    }
    setSaving(false);
  };

  const updateBook = async (id: string, values: Partial<Book>) => {
    const { error: updateError } = await supabase
      .from("community_books")
      .update(values)
      .eq("id", id);

    if (updateError) setError(updateError.message);
    else await loadData();
  };

  const deleteBook = async (book: Book) => {
    if (!window.confirm(`「${book.title}」စာအုပ်ကို ဖျက်မှာ သေချာပါသလား။`)) return;
    setSaving(true);
    const { error: deleteError } = await supabase
      .from("community_books")
      .delete()
      .eq("id", book.id);

    if (deleteError) setError(deleteError.message);
    else {
      await supabase.storage.from("community-books").remove([book.file_path]);
      setNotice("စာအုပ် ဖျက်ပြီးပါပြီ။");
      await loadData();
    }
    setSaving(false);
  };

  return (
    <main className="min-h-screen bg-[#F7F1E8] p-4 text-[#302326]">
      <div className="mx-auto max-w-5xl space-y-5">
        <header className="rounded-2xl bg-[#791E30] p-5 text-white">
          <p className="text-sm text-[#E2C17D]">PYINSARA ADMIN</p>
          <h1 className="mt-1 text-2xl font-bold">သစ္စာဓမ္မ စီမံခန့်ခွဲမှု</h1>
          <p className="mt-2 text-sm text-white/80">
            စာအုပ်၊ Audio၊ Video နှင့် Live များ
          </p>
        </header>

        <div className="grid grid-cols-2 gap-2">
          <button onClick={() => setTab("media")}
            className={`rounded-xl p-3 font-semibold ${tab === "media" ? "bg-[#791E30] text-white" : "bg-white"}`}>
            Audio / Video / Live ({media.length})
          </button>
          <button onClick={() => setTab("books")}
            className={`rounded-xl p-3 font-semibold ${tab === "books" ? "bg-[#791E30] text-white" : "bg-white"}`}>
            စာအုပ်များ ({books.length})
          </button>
        </div>

        {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {notice && <p className="rounded-xl bg-green-50 p-3 text-sm text-green-700">{notice}</p>}

        <section className="space-y-3 rounded-2xl border border-[#B99558]/40 bg-white p-4">
          <h2 className="font-bold">{tab === "media" ? "Media အသစ်တင်ရန်" : "စာအုပ် PDF အသစ်တင်ရန်"}</h2>

          <input value={title} onChange={(e) => setTitle(e.target.value)}
            placeholder="ခေါင်းစဉ် / စာအုပ်အမည်"
            className="w-full rounded-xl border p-3 text-sm" />

          <textarea value={description} onChange={(e) => setDescription(e.target.value)}
            placeholder="အကြောင်းအရာ"
            className="w-full rounded-xl border p-3 text-sm" />

          <input value={category} onChange={(e) => setCategory(e.target.value)}
            placeholder="အမျိုးအစား"
            className="w-full rounded-xl border p-3 text-sm" />

          <input value={teacher} onChange={(e) => setTeacher(e.target.value)}
            placeholder={tab === "books" ? "စာရေးသူ" : "ဆရာတော် / ဟောပြောသူ"}
            className="w-full rounded-xl border p-3 text-sm" />

          {tab === "media" && (
            <>
              <select value={mediaType} onChange={(e) => setMediaType(e.target.value)}
                className="w-full rounded-xl border p-3 text-sm">
                <option value="audio">Audio</option>
                <option value="video">Video</option>
                <option value="live">Live</option>
                <option value="replay">Replay</option>
              </select>
              <input value={youtubeUrl} onChange={(e) => setYoutubeUrl(e.target.value)}
                placeholder="YouTube URL (လိုအပ်ပါက)"
                className="w-full rounded-xl border p-3 text-sm" />
            </>
          )}

          <label className="block cursor-pointer rounded-xl border-2 border-dashed border-[#B99558] bg-[#FFFAF5] p-4 text-center font-semibold text-[#791E30]">
            ＋ Gallery / ဖုန်းထဲမှ ဖိုင်ရွေးရန်
            <input
              type="file"
              accept={tab === "books" ? "application/pdf,.pdf" : "audio/*,video/*"}
              onChange={(e) => chooseFile(e.target.files?.[0])}
              className="hidden"
            />
          </label>

          {file && (
            <div className="space-y-3 rounded-xl border bg-[#FFFAF5] p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="break-all text-sm font-semibold">{file.name}</p>
                <button type="button" onClick={clearSelectedFile}
                  className="shrink-0 rounded-lg border border-red-200 px-3 py-2 text-sm text-red-600">
                  ဖယ်ရှားရန်
                </button>
              </div>

              <p className="text-xs text-gray-500">
                Preview · {(file.size / (1024 * 1024)).toFixed(2)} MB
              </p>

              {file.type.startsWith("audio/") && (
                <audio controls src={filePreview} className="w-full" />
              )}

              {file.type.startsWith("video/") && (
                <video controls src={filePreview}
                  className="max-h-72 w-full rounded-lg bg-black" />
              )}

              {file.type === "application/pdf" && (
                <iframe src={filePreview}
                  title="PDF Preview"
                  className="h-[500px] w-full rounded-lg border bg-white" />
              )}
            </div>
          )}

          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={downloadAllowed}
              onChange={(e) => setDownloadAllowed(e.target.checked)} />
            Download ခွင့်ပြုမည်
          </label>

          <button disabled={saving}
            onClick={tab === "media" ? saveMedia : saveBook}
            className="w-full rounded-xl bg-[#791E30] p-3 font-semibold text-white disabled:opacity-50">
            {saving ? "လုပ်ဆောင်နေသည်..." : "တင်မည်"}
          </button>
        </section>

        {loading ? <OwlLoader className="!min-h-[150px]" /> : (
          <section className="space-y-3">
            <h2 className="font-bold">{tab === "media" ? "Media စာရင်း" : "စာအုပ်စာရင်း"}</h2>

            {tab === "media" && media.map((item) => (
              <article key={item.id} className="space-y-2 rounded-xl border bg-white p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">{item.title}</p>
                    <p className="text-xs text-gray-500">{item.media_type} · {item.content_status}</p>
                    {item.teacher_name && <p className="text-sm text-gray-500">{item.teacher_name}</p>}
                  </div>
                  <span className={`rounded-full px-2 py-1 text-xs ${item.is_active ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-600"}`}>
                    {item.is_active ? "Active" : "Inactive"}
                  </span>
                </div>
                {item.youtube_url && <a href={item.youtube_url} target="_blank" rel="noreferrer" className="block break-all text-sm text-blue-600 underline">YouTube ကြည့်ရန်</a>}
                <div className="flex flex-wrap gap-2">
                  <button onClick={() => updateMedia(item.id, { is_active: !item.is_active })}
                    className="rounded-lg border px-3 py-2 text-sm">
                    {item.is_active ? "ပိတ်မည်" : "ဖွင့်မည်"}
                  </button>
                  <button onClick={() => updateMedia(item.id, { download_allowed: !item.download_allowed })}
                    className="rounded-lg border px-3 py-2 text-sm">
                    Download {item.download_allowed ? "ပိတ်မည်" : "ခွင့်ပြုမည်"}
                  </button>
                  <button onClick={() => deleteMedia(item)} disabled={saving}
                    className="rounded-lg border border-red-200 px-3 py-2 text-sm text-red-600">
                    ဖျက်မည်
                  </button>
                </div>
              </article>
            ))}

            {tab === "books" && books.map((book) => (
              <article key={book.id} className="space-y-2 rounded-xl border bg-white p-4">
                <p className="font-semibold">{book.title}</p>
                <p className="text-sm text-gray-500">{book.author_name || book.teacher_name || "စာရေးသူ မဖော်ပြထား"}</p>
                <div className="flex flex-wrap gap-2">
                  <button onClick={() => updateBook(book.id, { is_active: !book.is_active })}
                    className="rounded-lg border px-3 py-2 text-sm">
                    {book.is_active ? "ပိတ်မည်" : "ဖွင့်မည်"}
                  </button>
                  <button onClick={() => updateBook(book.id, { download_allowed: !book.download_allowed })}
                    className="rounded-lg border px-3 py-2 text-sm">
                    Download {book.download_allowed ? "ပိတ်မည်" : "ခွင့်ပြုမည်"}
                  </button>
                  <button onClick={() => deleteBook(book)} disabled={saving}
                    className="rounded-lg border border-red-200 px-3 py-2 text-sm text-red-600">
                    ဖျက်မည်
                  </button>
                </div>
              </article>
            ))}
          </section>
        )}
      </div>
    </main>
  );
}
