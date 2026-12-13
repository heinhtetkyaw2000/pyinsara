"use client";

import OwlLoader from "@/components/owl-loader";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type Category = {
  id: string;
  name_my: string;
  slug: string;
  image_url: string | null;
  is_active: boolean;
  sort_order: number;
  created_at: string;
};

export default function AdminCategoriesPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [imageUrl, setImageUrl] = useState("");

  const loadCategories = useCallback(async () => {
    setLoading(true);
    setError("");

    const { data, error: queryError } = await supabase
      .from("categories")
      .select("*")
      .order("sort_order", { ascending: true });

    if (queryError) setError(queryError.message);
    else setCategories(data || []);

    setLoading(false);
  }, []);

  useEffect(() => {
    const refreshFromRealtime = () => { void loadCategories(); };
    window.addEventListener("pyinsara:data-changed", refreshFromRealtime);
    return () => window.removeEventListener("pyinsara:data-changed", refreshFromRealtime);
  }, [loadCategories]);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setSlug("");
    setImageUrl("");
  };

  const makeSlug = (value: string) =>
    value.trim().toLowerCase()
      .replace(/\s+/g, "-")
      .replace(/[^a-z0-9-]/g, "");

  const editCategory = (item: Category) => {
    setEditingId(item.id);
    setName(item.name_my);
    setSlug(item.slug);
    setImageUrl(item.image_url || "");
    setNotice("");
    setError("");
  };

  const saveCategory = async () => {
    if (!name.trim() || !slug.trim()) {
      setError("Category အမည်နဲ့ Slug ထည့်ပေးပါ။");
      return;
    }

    setSaving(true);
    setError("");
    setNotice("");

    const payload = {
      name_my: name.trim(),
      slug: makeSlug(slug),
      image_url: imageUrl.trim() || null,
    };

    const result = editingId
      ? await supabase.from("categories").update(payload).eq("id", editingId)
      : await supabase.from("categories").insert({
          ...payload,
          is_active: true,
          sort_order: categories.length + 1,
        });

    if (result.error) {
      setError(result.error.message);
    } else {
      setNotice(editingId ? "Category ပြင်ဆင်ပြီးပါပြီ။" : "Category အသစ် ထည့်ပြီးပါပြီ။");
      resetForm();
      await loadCategories();
    }

    setSaving(false);
  };

  const toggleCategory = async (item: Category) => {
    const { error: updateError } = await supabase
      .from("categories")
      .update({ is_active: !item.is_active })
      .eq("id", item.id);

    if (updateError) setError(updateError.message);
    else await loadCategories();
  };

  const deleteCategory = async (item: Category) => {
    if (!window.confirm(`「${item.name_my}」ကို ဖျက်မှာ သေချာပါသလား။`)) return;

    setSaving(true);
    const { error: deleteError } = await supabase
      .from("categories")
      .delete()
      .eq("id", item.id);

    if (deleteError) setError(deleteError.message);
    else {
      setNotice("Category ဖျက်ပြီးပါပြီ။");
      if (editingId === item.id) resetForm();
      await loadCategories();
    }
    setSaving(false);
  };

  const moveCategory = async (item: Category, direction: -1 | 1) => {
    const index = categories.findIndex((category) => category.id === item.id);
    const other = categories[index + direction];
    if (!other) return;

    const { error: firstError } = await supabase
      .from("categories")
      .update({ sort_order: other.sort_order })
      .eq("id", item.id);

    if (firstError) {
      setError(firstError.message);
      return;
    }

    const { error: secondError } = await supabase
      .from("categories")
      .update({ sort_order: item.sort_order })
      .eq("id", other.id);

    if (secondError) setError(secondError.message);
    else await loadCategories();
  };

  return (
    <main className="min-h-screen bg-[#F7F1E8] p-4 text-[#302326]">
      <div className="mx-auto max-w-4xl space-y-5">
        <header className="rounded-2xl bg-[#791E30] p-5 text-white">
          <p className="text-sm text-[#E2C17D]">PYINSARA ADMIN</p>
          <h1 className="mt-1 text-2xl font-bold">Categories စီမံခန့်ခွဲမှု</h1>
          <p className="mt-2 text-sm text-white/80">
            ကုန်ပစ္စည်းအမျိုးအစားများ စီမံရန်
          </p>
        </header>

        {error && (
          <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
            {error}
          </p>
        )}
        {notice && (
          <p className="rounded-xl bg-green-50 p-3 text-sm text-green-700">
            {notice}
          </p>
        )}

        <section className="space-y-3 rounded-2xl border border-[#B99558]/40 bg-white p-4">
          <h2 className="font-bold">
            {editingId ? "Category ပြင်ဆင်ရန်" : "Category အသစ်ထည့်ရန်"}
          </h2>

          <input
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (!editingId && !slug) setSlug(makeSlug(e.target.value));
            }}
            placeholder="Category မြန်မာအမည်"
            className="w-full rounded-xl border p-3 text-sm"
          />

          <input
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            placeholder="Category slug (ဥပမာ: powders)"
            className="w-full rounded-xl border p-3 text-sm"
          />

          <input
            value={imageUrl}
            onChange={(e) => setImageUrl(e.target.value)}
            placeholder="Image URL (မထည့်လည်းရသည်)"
            className="w-full rounded-xl border p-3 text-sm"
          />

          <div className="flex gap-2">
            <button
              disabled={saving}
              onClick={saveCategory}
              className="flex-1 rounded-xl bg-[#791E30] p-3 font-semibold text-white disabled:opacity-50"
            >
              {saving ? "သိမ်းနေသည်..." : editingId ? "ပြင်ဆင်သိမ်းမည်" : "Category ထည့်မည်"}
            </button>
            {editingId && (
              <button onClick={resetForm} className="rounded-xl border px-4">
                မလုပ်တော့
              </button>
            )}
          </div>
        </section>

        <section className="space-y-3 rounded-2xl border border-[#B99558]/40 bg-white p-4">
          <div className="flex items-center justify-between">
            <h2 className="font-bold">Category စာရင်း</h2>
            <span className="rounded-full bg-[#F7F1E8] px-3 py-1 text-sm font-bold">
              {categories.length} ခု
            </span>
          </div>

          {loading ? (
            <OwlLoader className="!min-h-[150px]" />
          ) : categories.length === 0 ? (
            <p className="py-8 text-center text-gray-500">
              Category မရှိသေးပါ။
            </p>
          ) : (
            categories.map((item, index) => (
              <article key={item.id} className="space-y-3 rounded-xl border p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold">{item.name_my}</p>
                    <p className="text-sm text-gray-500">{item.slug}</p>
                    <p className="mt-1 text-xs text-gray-400">
                      အစီအစဉ် {item.sort_order}
                    </p>
                  </div>
                  <span className={`rounded-full px-2 py-1 text-xs ${
                    item.is_active
                      ? "bg-green-100 text-green-700"
                      : "bg-gray-100 text-gray-600"
                  }`}>
                    {item.is_active ? "Active" : "Inactive"}
                  </span>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    disabled={index === 0 || saving}
                    onClick={() => moveCategory(item, -1)}
                    className="rounded-lg border px-3 py-2 text-sm disabled:opacity-30"
                  >
                    ↑ အပေါ်
                  </button>
                  <button
                    disabled={index === categories.length - 1 || saving}
                    onClick={() => moveCategory(item, 1)}
                    className="rounded-lg border px-3 py-2 text-sm disabled:opacity-30"
                  >
                    ↓ အောက်
                  </button>
                  <button
                    onClick={() => editCategory(item)}
                    className="rounded-lg border border-[#B99558] px-3 py-2 text-sm"
                  >
                    ပြင်မည်
                  </button>
                  <button
                    onClick={() => toggleCategory(item)}
                    className="rounded-lg border px-3 py-2 text-sm"
                  >
                    {item.is_active ? "ပိတ်မည်" : "ဖွင့်မည်"}
                  </button>
                  <button
                    disabled={saving}
                    onClick={() => deleteCategory(item)}
                    className="rounded-lg border border-red-200 px-3 py-2 text-sm text-red-600"
                  >
                    ဖျက်မည်
                  </button>
                </div>
              </article>
            ))
          )}
        </section>
      </div>
    </main>
  );
}
