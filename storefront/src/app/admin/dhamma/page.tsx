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
  description: string | null;
  cover_path?: string | null;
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

// Admin အဟောင်းက သိမ်းခဲ့သော "live"/"replay" ကို customer တန်ဖိုးများသို့ ညှိသည်။
const normalizeMediaType = (type: string) =>
  type === "live" ? "youtube_live" : type === "replay" ? "youtube_replay" : type;

const mediaTypeLabel = (type: string) =>
  ({
    // prettier-ignore
    audio: "အသံတရား",
    video: "ဗီဒီယို (ဖိုင်)",
    youtube_video: "YouTube ဗီဒီယို",
    youtube_live: "YouTube LIVE တိုက်ရိုက်",
    youtube_replay: "YouTube ပြန်လည်ကြည့်ရှုရန်",
  } as Record<string, string>)[normalizeMediaType(type)] || type;

const statusLabel = (status: string) =>
  ({ published: "ထုတ်ဝေပြီး", ended: "ပြီးဆုံးပြီး", draft: "မူကြမ်း" } as Record<string, string>)[status] ||
  status;

const toLocalInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const fromLocalInput = (value: string) =>
  value ? new Date(value).toISOString() : null;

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
  const [scheduledAt, setScheduledAt] = useState("");
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState("");

  // ပြင်ဆင်ရန် (edit) အခြေအနေ
  const [editingId, setEditingId] = useState("");
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editCategory, setEditCategory] = useState("");
  const [editTeacher, setEditTeacher] = useState("");
  const [editMediaType, setEditMediaType] = useState("video");
  const [editYoutubeUrl, setEditYoutubeUrl] = useState("");
  const [editScheduledAt, setEditScheduledAt] = useState("");
  const [editCoverFile, setEditCoverFile] = useState<File | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");

    const [mediaResult, bookResult] = await Promise.all([
      supabase.from("dhamma_media").select("*").order("sort_order"),
      supabase.from("community_books").select("*").order("sort_order"),
    ]);

    if (mediaResult.error) setError(mediaResult.error.message);
    else
      setMedia(
        (mediaResult.data || []).map((item: Media) => ({
          ...item,
          media_type: normalizeMediaType(item.media_type),
        }))
      );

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
      setError("အသံ သို့မဟုတ် ဗီဒီယို ဖိုင်သာ ရွေးချယ်ပါ။");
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

  const chooseCover = (
    selected: File | undefined,
    setCover: (f: File | null) => void,
    setPreview?: (v: string) => void
  ) => {
    if (!selected) return;
    if (!selected.type.startsWith("image/")) {
      setError("အဖုံးပုံအတွက် ပုံဖိုင်သာ ရွေးချယ်ပါ။");
      return;
    }
    if (selected.size > 10 * 1024 * 1024) {
      setError("အဖုံးပုံ အရွယ်အစား 10MB ထက် မကျော်ရပါ။");
      return;
    }
    setError("");
    setCover(selected);
    setPreview?.(URL.createObjectURL(selected));
  };

  const uploadCover = async (bucket: string, cover: File) => {
    const safeName = cover.name.replace(/[^a-zA-Z0-9._-]/g, "-");
    const path = `covers/${crypto.randomUUID()}-${safeName}`;
    const { error } = await supabase.storage.from(bucket).upload(path, cover);
    return error ? null : path;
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
    const isYoutube = mediaType.startsWith("youtube_");
    if (isYoutube && !youtubeUrl.trim()) {
      setError("YouTube လင့်ခ် ထည့်ပေးပါ။");
      return;
    }
    if (!isYoutube && !file) {
      setError("အသံ / ဗီဒီယို ဖိုင် ရွေးချယ်ပေးပါ။");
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

    let coverPath: string | null = null;
    if (coverFile) {
      coverPath = await uploadCover("dhamma-media", coverFile);
      if (!coverPath) setNotice("အဖုံးပုံ တင်မရပါ၊ ကျန်အကြောင်းအရာကို ဆက်သိမ်းပါမည်။");
    }

    const { error: insertError } = await supabase.from("dhamma_media").insert({
      title: title.trim(),
      description: description.trim() || null,
      category: category.trim() || null,
      teacher_name: teacher.trim() || null,
      media_type: mediaType,
      file_path: filePath,
      cover_path: coverPath,
      youtube_url: youtubeUrl.trim() || null,
      download_allowed: downloadAllowed,
      is_active: true,
      content_status: "published",
      scheduled_at: fromLocalInput(scheduledAt),
      sort_order: media.length + 1,
    });

    if (insertError) {
      const cleanup = [filePath, coverPath].filter(Boolean) as string[];
      if (cleanup.length)
        await supabase.storage.from("dhamma-media").remove(cleanup);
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
      setScheduledAt("");
      setCoverFile(null);
      setCoverPreview("");
      setNotice("တရားတော် ထည့်ပြီးပါပြီ။");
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
      const paths = [item.file_path, item.cover_path].filter(Boolean) as string[];
      if (paths.length) {
        await supabase.storage.from("dhamma-media").remove(paths);
      }
      setNotice("တရားတော် ဖျက်ပြီးပါပြီ။");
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

    let coverPath: string | null = null;
    if (coverFile) {
      coverPath = await uploadCover("community-books", coverFile);
      if (!coverPath) setNotice("အဖုံးပုံ တင်မရပါ၊ ကျန်အကြောင်းအရာကို ဆက်သိမ်းပါမည်။");
    }

    const bookRow = {
      title: title.trim(),
      description: description.trim() || null,
      category: category.trim() || null,
      author_name: teacher.trim() || null,
      file_path: path,
      file_type: "pdf",
      is_active: true,
      download_allowed: downloadAllowed,
      sort_order: books.length + 1,
    };
    // cover_path ကော်လံ မရှိသေးလျှင် ၎င်းမပါဘဲ ပြန်သိမ်းသည် (tolerant)။
    let { error: insertError } = await supabase
      .from("community_books")
      .insert(
        (coverPath ? { ...bookRow, cover_path: coverPath } : bookRow) as Record<
          string,
          unknown
        >
      );
    if (insertError && coverPath) {
      const retry = await supabase.from("community_books").insert(bookRow);
      if (!retry.error) {
        await supabase.storage.from("community-books").remove([coverPath]);
        setNotice("စာအုပ် သိမ်းပြီးပါပြီ။ အဖုံးပုံ ကော်လံ မရှိသေး၍ ပုံကို မသိမ်းနိုင်ပါ။");
      }
      insertError = retry.error;
    }

    if (insertError) {
      const cleanup = [path, coverPath].filter(Boolean) as string[];
      await supabase.storage.from("community-books").remove(cleanup);
      setError(insertError.message);
    } else {
      setTitle("");
      setDescription("");
      setCategory("");
      setTeacher("");
      setFile(null);
      setFilePreview("");
      setDownloadAllowed(false);
      setCoverFile(null);
      setCoverPreview("");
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
      await supabase.storage
        .from("community-books")
        .remove([book.file_path, book.cover_path].filter(Boolean) as string[]);
      setNotice("စာအုပ် ဖျက်ပြီးပါပြီ။");
      await loadData();
    }
    setSaving(false);
  };

  const startEditMedia = (item: Media) => {
    setEditingId(item.id);
    setEditTitle(item.title);
    setEditDescription(item.description || "");
    setEditCategory(item.category || "");
    setEditTeacher(item.teacher_name || "");
    setEditMediaType(normalizeMediaType(item.media_type));
    setEditYoutubeUrl(item.youtube_url || "");
    setEditScheduledAt(toLocalInput(item.scheduled_at));
    setEditCoverFile(null);
  };

  const startEditBook = (book: Book) => {
    setEditingId(book.id);
    setEditTitle(book.title);
    setEditDescription(book.description || "");
    setEditCategory(book.category || "");
    setEditTeacher(book.author_name || book.teacher_name || "");
    setEditCoverFile(null);
  };

  const saveEditMedia = async (item: Media) => {
    if (!editTitle.trim()) {
      setError("ခေါင်းစဉ် ထည့်ပေးပါ။");
      return;
    }
    setSaving(true);
    setError("");
    let coverPath = item.cover_path;
    if (editCoverFile) {
      const uploaded = await uploadCover("dhamma-media", editCoverFile);
      if (uploaded) coverPath = uploaded;
      else setNotice("အဖုံးပုံ တင်မရပါ၊ ကျန်ပြင်ဆင်မှုကို ဆက်သိမ်းပါမည်။");
    }
    const { error: updateError } = await supabase
      .from("dhamma_media")
      .update({
        title: editTitle.trim(),
        description: editDescription.trim() || null,
        category: editCategory.trim() || null,
        teacher_name: editTeacher.trim() || null,
        media_type: editMediaType,
        youtube_url: editYoutubeUrl.trim() || null,
        scheduled_at: fromLocalInput(editScheduledAt),
        cover_path: coverPath,
        updated_at: new Date().toISOString(),
      })
      .eq("id", item.id);
    if (updateError) setError(updateError.message);
    else {
      setEditingId("");
      setNotice("ပြင်ဆင်ပြီးပါပြီ။");
      await loadData();
    }
    setSaving(false);
  };

  const saveEditBook = async (book: Book) => {
    if (!editTitle.trim()) {
      setError("စာအုပ်အမည် ထည့်ပေးပါ။");
      return;
    }
    setSaving(true);
    setError("");
    const values: Record<string, unknown> = {
      title: editTitle.trim(),
      description: editDescription.trim() || null,
      category: editCategory.trim() || null,
      author_name: editTeacher.trim() || null,
    };
    let coverPath: string | null = null;
    if (editCoverFile) {
      coverPath = await uploadCover("community-books", editCoverFile);
      if (!coverPath) setNotice("အဖုံးပုံ တင်မရပါ၊ ကျန်ပြင်ဆင်မှုကို ဆက်သိမ်းပါမည်။");
    }
    let { error: updateError } = await supabase
      .from("community_books")
      .update(coverPath ? { ...values, cover_path: coverPath } : values)
      .eq("id", book.id);
    if (updateError && coverPath) {
      // cover_path ကော်လံ မရှိသေးလျှင် ပုံမပါဘဲ ပြန်သိမ်းသည်။
      const retry = await supabase
        .from("community_books")
        .update(values)
        .eq("id", book.id);
      if (!retry.error) {
        await supabase.storage.from("community-books").remove([coverPath]);
        setNotice("ပြင်ဆင်ပြီးပါပြီ။ အဖုံးပုံ ကော်လံ မရှိသေး၍ ပုံကို မသိမ်းနိုင်ပါ။");
      }
      updateError = retry.error;
    }
    if (updateError) setError(updateError.message);
    else {
      setEditingId("");
      setNotice((old) => old || "ပြင်ဆင်ပြီးပါပြီ။");
      await loadData();
    }
    setSaving(false);
  };

  const editForm = (kind: "media" | "book", onSave: () => void) => (
    <div className="space-y-3 rounded-2xl border border-[#e2c17d]/70 bg-[#fffaf2] p-3.5 shadow-inner sm:p-4">
      <input value={editTitle} onChange={(e) => setEditTitle(e.target.value)}
        placeholder="ခေါင်းစဉ် / စာအုပ်အမည်" className="w-full rounded-2xl border border-[#e2c17d]/80 bg-[#fffaf2] px-4 py-3 text-sm leading-6 text-[#302326] outline-none transition placeholder:text-stone-400 focus:border-[#791e30] focus:bg-white focus:ring-4 focus:ring-[#e2c17d]/25" />
      <textarea value={editDescription} onChange={(e) => setEditDescription(e.target.value)}
        placeholder="အကြောင်းအရာ" rows={3}
        className="min-h-24 w-full resize-y rounded-2xl border border-[#e2c17d]/80 bg-white px-4 py-3 text-sm leading-7 text-[#302326] outline-none transition placeholder:text-stone-400 focus:border-[#791e30] focus:ring-4 focus:ring-[#e2c17d]/25" />
      <div className="grid gap-3 sm:grid-cols-2">
        <input value={editCategory} onChange={(e) => setEditCategory(e.target.value)}
          placeholder="အမျိုးအစား" className="w-full rounded-2xl border border-[#e2c17d]/80 bg-[#fffaf2] px-4 py-3 text-sm leading-6 text-[#302326] outline-none transition placeholder:text-stone-400 focus:border-[#791e30] focus:bg-white focus:ring-4 focus:ring-[#e2c17d]/25" />
        <input value={editTeacher} onChange={(e) => setEditTeacher(e.target.value)}
          placeholder={kind === "book" ? "စာရေးသူ" : "ဆရာတော် / ဟောပြောသူ"}
          className="w-full rounded-2xl border border-[#e2c17d]/80 bg-[#fffaf2] px-4 py-3 text-sm leading-6 text-[#302326] outline-none transition placeholder:text-stone-400 focus:border-[#791e30] focus:bg-white focus:ring-4 focus:ring-[#e2c17d]/25" />
      </div>
      {kind === "media" && (
        <>
          <select value={editMediaType} onChange={(e) => setEditMediaType(e.target.value)}
            className="w-full rounded-2xl border border-[#e2c17d]/80 bg-[#fffaf2] px-4 py-3 text-sm leading-6 text-[#302326] outline-none transition placeholder:text-stone-400 focus:border-[#791e30] focus:bg-white focus:ring-4 focus:ring-[#e2c17d]/25">
            <option value="audio">အသံတရား</option>
            <option value="video">ဗီဒီယို (ဖိုင်)</option>
            <option value="youtube_video">YouTube ဗီဒီယို</option>
            <option value="youtube_live">YouTube LIVE တိုက်ရိုက်</option>
            <option value="youtube_replay">YouTube ပြန်လည်ကြည့်ရှုရန်</option>
          </select>
          <input value={editYoutubeUrl} onChange={(e) => setEditYoutubeUrl(e.target.value)}
            placeholder="YouTube လင့်ခ် (လိုအပ်ပါက)" className="w-full rounded-2xl border border-[#e2c17d]/80 bg-[#fffaf2] px-4 py-3 text-sm leading-6 text-[#302326] outline-none transition placeholder:text-stone-400 focus:border-[#791e30] focus:bg-white focus:ring-4 focus:ring-[#e2c17d]/25" />
          <label className="block rounded-2xl border border-[#e2c17d]/60 bg-white p-3.5 text-xs font-semibold leading-5 text-stone-600">
            အချိန်ဇယား (scheduled)
            <input type="datetime-local" value={editScheduledAt}
              onChange={(e) => setEditScheduledAt(e.target.value)}
              className="mt-2 w-full rounded-2xl border border-[#e2c17d]/80 bg-white px-4 py-3 text-sm leading-6 text-[#302326] outline-none transition focus:border-[#791e30] focus:ring-4 focus:ring-[#e2c17d]/25" />
          </label>
        </>
      )}
      <label className="block cursor-pointer rounded-2xl border-2 border-dashed border-[#e2c17d] bg-white px-4 py-4 text-center text-sm font-semibold leading-6 text-[#791e30] transition hover:border-[#c99b4a] hover:bg-[#fdf3df] active:scale-[0.99]">
        {editCoverFile ? `အဖုံးပုံ - ${editCoverFile.name}` : "＋ အဖုံးပုံ ရွေးရန် / ပြောင်းရန်"}
        <input type="file" accept="image/*" className="hidden"
          onChange={(e) => chooseCover(e.target.files?.[0], setEditCoverFile)} />
      </label>
      <div className="flex gap-2">
        <button onClick={onSave} disabled={saving}
          className="min-h-11 flex-1 rounded-xl bg-gradient-to-r from-[#541522] to-[#791e30] px-4 py-2.5 text-sm font-bold text-white shadow-md shadow-[#541522]/20 transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50">
          သိမ်းမည်
        </button>
        <button onClick={() => setEditingId("")}
          className="min-h-11 flex-1 rounded-xl border border-[#e2c17d] bg-white px-4 py-2.5 text-sm font-semibold text-[#791e30] transition hover:bg-[#f7ecd4] active:scale-[0.98]">
          မလုပ်တော့ပါ
        </button>
      </div>
    </div>
  );

  return (
    <main className="min-h-screen bg-[#f8f1e6] p-3 text-[#302326] antialiased sm:p-4 md:p-6">
      <div className="mx-auto max-w-5xl space-y-4 sm:space-y-5">
        <header className="relative overflow-hidden rounded-[1.75rem] bg-gradient-to-br from-[#2a0a12] via-[#541522] to-[#791e30] p-5 text-white shadow-lg shadow-[#541522]/20 sm:p-6">
          <div className="pointer-events-none absolute -right-4 -top-10 select-none text-[130px] leading-none text-[#e2c17d]/10">☸</div>
          <p className="relative flex items-center gap-2.5 text-[11px] font-bold tracking-[0.24em] text-[#e2c17d]">
            <span className="h-px w-8 bg-gradient-to-r from-transparent to-[#e2c17d]" />
            PYINSARA စီမံခန့်ခွဲမှု
          </p>
          <h1 className="relative mt-2.5 text-[1.65rem] font-black leading-10 sm:text-3xl">သစ္စာဓမ္မ စီမံခန့်ခွဲမှု</h1>
          <p className="relative mt-1.5 text-sm leading-6 text-rose-50/85">
            စာအုပ်၊ အသံတရား၊ ဗီဒီယိုနှင့် LIVE များ
          </p>
        </header>

        <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-[#e2c17d]/55 bg-white p-1.5 shadow-[0_8px_24px_rgba(84,21,34,0.06)]">
          <button onClick={() => setTab("media")}
            className={`min-h-12 rounded-xl px-3 py-2.5 text-[13px] font-bold leading-5 transition active:scale-[0.98] sm:text-sm ${tab === "media" ? "bg-gradient-to-r from-[#541522] to-[#791e30] text-white shadow-md shadow-[#541522]/25" : "text-[#704b36] hover:bg-[#f7f1e8] hover:text-[#791e30]"}`}>
            အသံ / ဗီဒီယို / LIVE ({media.length})
          </button>
          <button onClick={() => setTab("books")}
            className={`min-h-12 rounded-xl px-3 py-2.5 text-[13px] font-bold leading-5 transition active:scale-[0.98] sm:text-sm ${tab === "books" ? "bg-gradient-to-r from-[#541522] to-[#791e30] text-white shadow-md shadow-[#541522]/25" : "text-[#704b36] hover:bg-[#f7f1e8] hover:text-[#791e30]"}`}>
            စာအုပ်များ ({books.length})
          </button>
        </div>

        {error && <p className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-700">{error}</p>}
        {notice && <p className="rounded-2xl border border-green-200 bg-green-50 px-4 py-3 text-sm leading-6 text-green-700">{notice}</p>}

        <section className="space-y-3.5 rounded-[1.75rem] border border-[#e2c17d]/55 bg-white p-4 shadow-[0_12px_36px_rgba(84,21,34,0.08)] sm:p-6">
          <h2 className="border-l-4 border-[#e2c17d] pl-3 text-base font-black leading-7 text-[#541522]">{tab === "media" ? "တရားတော် အသစ်တင်ရန်" : "စာအုပ် PDF အသစ်တင်ရန်"}</h2>

          <input value={title} onChange={(e) => setTitle(e.target.value)}
            placeholder="ခေါင်းစဉ် / စာအုပ်အမည်"
            className="w-full rounded-2xl border border-[#e2c17d]/80 bg-[#fffaf2] px-4 py-3 text-sm leading-6 text-[#302326] outline-none transition placeholder:text-stone-400 focus:border-[#791e30] focus:bg-white focus:ring-4 focus:ring-[#e2c17d]/25" />

          <textarea value={description} onChange={(e) => setDescription(e.target.value)}
            placeholder="အကြောင်းအရာ" rows={3}
            className="min-h-24 w-full resize-y rounded-2xl border border-[#e2c17d]/80 bg-[#fffaf2] px-4 py-3 text-sm leading-7 text-[#302326] outline-none transition placeholder:text-stone-400 focus:border-[#791e30] focus:bg-white focus:ring-4 focus:ring-[#e2c17d]/25" />

          <div className="grid gap-3.5 sm:grid-cols-2">
            <input value={category} onChange={(e) => setCategory(e.target.value)}
              placeholder="အမျိုးအစား"
              className="w-full rounded-2xl border border-[#e2c17d]/80 bg-[#fffaf2] px-4 py-3 text-sm leading-6 text-[#302326] outline-none transition placeholder:text-stone-400 focus:border-[#791e30] focus:bg-white focus:ring-4 focus:ring-[#e2c17d]/25" />
            <input value={teacher} onChange={(e) => setTeacher(e.target.value)}
              placeholder={tab === "books" ? "စာရေးသူ" : "ဆရာတော် / ဟောပြောသူ"}
              className="w-full rounded-2xl border border-[#e2c17d]/80 bg-[#fffaf2] px-4 py-3 text-sm leading-6 text-[#302326] outline-none transition placeholder:text-stone-400 focus:border-[#791e30] focus:bg-white focus:ring-4 focus:ring-[#e2c17d]/25" />
          </div>

          {tab === "media" && (
            <>
              <select value={mediaType} onChange={(e) => setMediaType(e.target.value)}
                className="w-full rounded-2xl border border-[#e2c17d]/80 bg-[#fffaf2] px-4 py-3 text-sm leading-6 text-[#302326] outline-none transition placeholder:text-stone-400 focus:border-[#791e30] focus:bg-white focus:ring-4 focus:ring-[#e2c17d]/25">
                <option value="audio">အသံတရား</option>
                <option value="video">ဗီဒီယို (ဖိုင်)</option>
                <option value="youtube_video">YouTube ဗီဒီယို</option>
                <option value="youtube_live">YouTube LIVE တိုက်ရိုက်</option>
                <option value="youtube_replay">YouTube ပြန်လည်ကြည့်ရှုရန်</option>
              </select>
              <input value={youtubeUrl} onChange={(e) => setYoutubeUrl(e.target.value)}
                placeholder="YouTube လင့်ခ် (လိုအပ်ပါက)"
                className="w-full rounded-2xl border border-[#e2c17d]/80 bg-[#fffaf2] px-4 py-3 text-sm leading-6 text-[#302326] outline-none transition placeholder:text-stone-400 focus:border-[#791e30] focus:bg-white focus:ring-4 focus:ring-[#e2c17d]/25" />
              <label className="block rounded-2xl border border-[#e2c17d]/60 bg-[#fffaf2] p-3.5 text-xs font-semibold leading-5 text-stone-600">
                အချိန်ဇယား (scheduled) — အနာဂတ်အချိန်ဖြစ်လျှင် LIVE မဟုတ်ပါက
                ထိုအချိန်မတိုင်မီ customer ဘက်တွင် မပြပါ
                <input type="datetime-local" value={scheduledAt}
                  onChange={(e) => setScheduledAt(e.target.value)}
                  className="mt-2 w-full rounded-2xl border border-[#e2c17d]/80 bg-white px-4 py-3 text-sm leading-6 text-[#302326] outline-none transition focus:border-[#791e30] focus:ring-4 focus:ring-[#e2c17d]/25" />
              </label>
            </>
          )}

          <label className="block cursor-pointer rounded-2xl border-2 border-dashed border-[#e2c17d] bg-[#fffaf2] px-4 py-5 text-center text-sm font-bold leading-6 text-[#791e30] transition hover:border-[#c99b4a] hover:bg-[#fdf3df] active:scale-[0.99] sm:text-base">
            ＋ Gallery / ဖုန်းထဲမှ ဖိုင်ရွေးရန်
            <input
              type="file"
              accept={tab === "books" ? "application/pdf,.pdf" : "audio/*,video/*"}
              onChange={(e) => chooseFile(e.target.files?.[0])}
              className="hidden"
            />
          </label>

          {file && (
            <div className="space-y-3 rounded-2xl border border-[#e2c17d]/60 bg-[#fffaf2] p-3.5 sm:p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="min-w-0 break-all text-sm font-semibold leading-6 text-[#541522]">{file.name}</p>
                <button type="button" onClick={clearSelectedFile}
                  className="min-h-10 shrink-0 rounded-xl border border-red-200 bg-red-50/60 px-3.5 py-2 text-sm font-semibold text-red-600 transition hover:bg-red-50 active:scale-[0.97]">
                  ဖယ်ရှားရန်
                </button>
              </div>

              <p className="text-xs font-semibold text-[#987b5b]">
                အစမ်းကြည့်ရှုရန် · {(file.size / (1024 * 1024)).toFixed(2)} MB
              </p>

              {file.type.startsWith("audio/") && (
                <audio controls src={filePreview} className="w-full rounded-full bg-[#f7f1e8] ring-1 ring-[#e2c17d]/60" />
              )}

              {file.type.startsWith("video/") && (
                <video controls src={filePreview}
                  className="aspect-video max-h-80 w-full rounded-2xl bg-black shadow-md ring-1 ring-[#541522]/20" />
              )}

              {file.type === "application/pdf" && (
                <iframe src={filePreview}
                  title="PDF အစမ်းကြည့်ရှုရန်"
                  className="h-[420px] w-full rounded-2xl border border-[#e2c17d]/60 bg-white sm:h-[500px]" />
              )}
            </div>
          )}

          <label className="block cursor-pointer rounded-2xl border-2 border-dashed border-[#e2c17d] bg-[#fffaf2] px-4 py-5 text-center text-sm font-bold leading-6 text-[#791e30] transition hover:border-[#c99b4a] hover:bg-[#fdf3df] active:scale-[0.99] sm:text-base">
            {coverFile ? `အဖုံးပုံ - ${coverFile.name}` : "＋ အဖုံးပုံ ရွေးရန် (လိုအပ်ပါက)"}
            <input type="file" accept="image/*" className="hidden"
              onChange={(e) => chooseCover(e.target.files?.[0], setCoverFile, setCoverPreview)} />
          </label>
          {coverPreview && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={coverPreview} alt="အဖုံးပုံ အစမ်းကြည့်ရှုရန်"
              className="aspect-[16/9] max-h-64 w-full rounded-2xl object-cover shadow-md ring-1 ring-[#541522]/15" />
          )}

          <label className="flex cursor-pointer items-center gap-3 rounded-2xl border border-[#e2c17d]/60 bg-[#fffaf2] px-4 py-3.5 text-sm font-semibold text-[#541522] transition hover:bg-[#fdf3df]">
            <input type="checkbox" checked={downloadAllowed}
              className="h-5 w-5 shrink-0 accent-[#791e30]"
              onChange={(e) => setDownloadAllowed(e.target.checked)} />
            ဒေါင်းလုဒ် ခွင့်ပြုမည်
          </label>

          <button disabled={saving}
            onClick={tab === "media" ? saveMedia : saveBook}
            className="min-h-[52px] w-full rounded-2xl bg-gradient-to-r from-[#541522] to-[#791e30] px-4 py-3.5 text-base font-black leading-6 text-white shadow-lg shadow-[#541522]/25 transition hover:brightness-110 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50">
            {saving ? "လုပ်ဆောင်နေသည်..." : "တင်မည်"}
          </button>
        </section>

        {loading ? <OwlLoader className="!min-h-[150px]" /> : (
          <section className="space-y-3.5">
            <h2 className="border-l-4 border-[#e2c17d] pl-3 text-base font-black leading-7 text-[#541522]">{tab === "media" ? "တရားတော် စာရင်း" : "စာအုပ်စာရင်း"}</h2>

            {tab === "media" && media.map((item) => (
              <article key={item.id} className="space-y-3 rounded-[1.5rem] border border-[#e2c17d]/55 bg-white p-4 shadow-[0_8px_26px_rgba(84,21,34,0.06)] sm:p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="break-words font-bold leading-7 text-[#541522]">{item.title}</p>
                    <p className="mt-0.5 break-words text-xs leading-5 text-stone-500">
                      {mediaTypeLabel(item.media_type)} · {statusLabel(item.content_status)}
                      {item.category ? ` · ${item.category}` : ""}
                      {item.scheduled_at
                        ? ` · ${new Date(item.scheduled_at).toLocaleString()}`
                        : ""}
                    </p>
                    {item.teacher_name && <p className="mt-1 text-sm leading-6 text-[#987b5b]">{item.teacher_name}</p>}
                  </div>
                  <span className={`shrink-0 rounded-full border px-3 py-1 text-xs font-bold leading-5 ${item.is_active ? "border-green-200 bg-green-50 text-green-700" : "border-stone-200 bg-stone-100 text-stone-500"}`}>
                    {item.is_active ? "ဖွင့်ထား" : "ပိတ်ထား"}
                  </span>
                </div>
                {item.youtube_url && <a href={item.youtube_url} target="_blank" rel="noreferrer" className="block break-all rounded-xl bg-[#fbf5ea] px-3.5 py-2.5 text-sm font-semibold leading-6 text-[#791e30] underline decoration-[#e2c17d] decoration-2 underline-offset-4 transition hover:bg-[#f7ecd4]">YouTube ကြည့်ရန်</a>}
                <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                  <button onClick={() => updateMedia(item.id, { is_active: !item.is_active })}
                    className="min-h-11 flex-1 rounded-xl border border-[#e2c17d]/80 bg-[#fffaf2] px-3 py-2.5 text-[13px] font-bold leading-5 text-[#791e30] transition hover:border-[#e2c17d] hover:bg-[#f7ecd4] active:scale-[0.97] sm:text-sm">
                    {item.is_active ? "ပိတ်မည်" : "ဖွင့်မည်"}
                  </button>
                  <button onClick={() => updateMedia(item.id, { download_allowed: !item.download_allowed })}
                    className="min-h-11 flex-1 rounded-xl border border-[#e2c17d]/80 bg-[#fffaf2] px-3 py-2.5 text-[13px] font-bold leading-5 text-[#791e30] transition hover:border-[#e2c17d] hover:bg-[#f7ecd4] active:scale-[0.97] sm:text-sm">
                    ဒေါင်းလုဒ် {item.download_allowed ? "ပိတ်မည်" : "ခွင့်ပြုမည်"}
                  </button>
                  <button onClick={() => startEditMedia(item)}
                    className="min-h-11 flex-1 rounded-xl border border-[#e2c17d]/80 bg-[#fffaf2] px-3 py-2.5 text-[13px] font-bold leading-5 text-[#791e30] transition hover:border-[#e2c17d] hover:bg-[#f7ecd4] active:scale-[0.97] sm:text-sm">
                    ပြင်ဆင်မည်
                  </button>
                  <button onClick={() => deleteMedia(item)} disabled={saving}
                    className="min-h-11 flex-1 rounded-xl border border-red-200 bg-red-50/60 px-3 py-2.5 text-[13px] font-bold leading-5 text-red-600 transition hover:bg-red-50 active:scale-[0.97] sm:text-sm">
                    ဖျက်မည်
                  </button>
                </div>
                {editingId === item.id &&
                  editForm("media", () => void saveEditMedia(item))}
              </article>
            ))}

            {tab === "books" && books.map((book) => (
              <article key={book.id} className="space-y-3 rounded-[1.5rem] border border-[#e2c17d]/55 bg-white p-4 shadow-[0_8px_26px_rgba(84,21,34,0.06)] sm:p-5">
                <p className="break-words font-bold leading-7 text-[#541522]">{book.title}</p>
                <p className="text-sm leading-6 text-[#987b5b]">
                  {book.author_name || book.teacher_name || "စာရေးသူ မဖော်ပြထား"}
                  {book.category ? ` · ${book.category}` : ""}
                </p>
                <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                  <button onClick={() => updateBook(book.id, { is_active: !book.is_active })}
                    className="min-h-11 flex-1 rounded-xl border border-[#e2c17d]/80 bg-[#fffaf2] px-3 py-2.5 text-[13px] font-bold leading-5 text-[#791e30] transition hover:border-[#e2c17d] hover:bg-[#f7ecd4] active:scale-[0.97] sm:text-sm">
                    {book.is_active ? "ပိတ်မည်" : "ဖွင့်မည်"}
                  </button>
                  <button onClick={() => updateBook(book.id, { download_allowed: !book.download_allowed })}
                    className="min-h-11 flex-1 rounded-xl border border-[#e2c17d]/80 bg-[#fffaf2] px-3 py-2.5 text-[13px] font-bold leading-5 text-[#791e30] transition hover:border-[#e2c17d] hover:bg-[#f7ecd4] active:scale-[0.97] sm:text-sm">
                    ဒေါင်းလုဒ် {book.download_allowed ? "ပိတ်မည်" : "ခွင့်ပြုမည်"}
                  </button>
                  <button onClick={() => startEditBook(book)}
                    className="min-h-11 flex-1 rounded-xl border border-[#e2c17d]/80 bg-[#fffaf2] px-3 py-2.5 text-[13px] font-bold leading-5 text-[#791e30] transition hover:border-[#e2c17d] hover:bg-[#f7ecd4] active:scale-[0.97] sm:text-sm">
                    ပြင်ဆင်မည်
                  </button>
                  <button onClick={() => deleteBook(book)} disabled={saving}
                    className="min-h-11 flex-1 rounded-xl border border-red-200 bg-red-50/60 px-3 py-2.5 text-[13px] font-bold leading-5 text-red-600 transition hover:bg-red-50 active:scale-[0.97] sm:text-sm">
                    ဖျက်မည်
                  </button>
                </div>
                {editingId === book.id &&
                  editForm("book", () => void saveEditBook(book))}
              </article>
            ))}
          </section>
        )}
      </div>
    </main>
  );
}
