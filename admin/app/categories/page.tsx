"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "../../lib/supabase";

type Category = {
  id: string;
  name_my: string;
  slug: string;
  is_active: boolean;
  sort_order: number;
};

const defaults = ["အမှုန့်များ", "ငါးပိငါးခြောက်", "သောက်စရာ", "စားစရာ"];

export default function CategoriesPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function loadCategories() {
    const { data, error } = await supabase
      .from("categories")
      .select("*")
      .order("sort_order", { ascending: true });

    if (error) {
      alert(error.message);
      return;
    }
    setCategories((data || []) as Category[]);
  }

  useEffect(() => {
    loadCategories();
  }, []);

  function makeSlug(value: string) {
    return value.trim().toLowerCase().replace(/\s+/g, "-") + "-" + Date.now().toString().slice(-5);
  }

  async function saveCategory() {
    const cleanName = name.trim();
    if (!cleanName) {
      alert("အမျိုးအစားအမည် ဖြည့်ပေးပါ");
      return;
    }

    setLoading(true);

    const result = editing
      ? await supabase.from("categories").update({ name_my: cleanName }).eq("id", editing)
      : await supabase.from("categories").insert({
          name_my: cleanName,
          slug: makeSlug(cleanName),
          is_active: true,
          sort_order: categories.length + 1,
        });

    if (result.error) {
      alert(result.error.message);
    } else {
      setName("");
      setEditing(null);
      await loadCategories();
    }

    setLoading(false);
  }

  async function deleteCategory(id: string) {
    if (!window.confirm("ဒီအမျိုးအစားကို ဖျက်မှာ သေချာပါသလား။")) return;

    const { error } = await supabase.from("categories").delete().eq("id", id);
    if (error) {
      alert(error.message);
      return;
    }
    await loadCategories();
  }

  async function addDefaults() {
    setLoading(true);

    const existing = new Set(categories.map((item) => item.name_my));
    const missing = defaults.filter((item) => !existing.has(item));

    if (missing.length === 0) {
      alert("အမျိုးအစား ၄ မျိုး ရှိပြီးသားပါ");
      setLoading(false);
      return;
    }

    const rows = missing.map((item, index) => ({
      name_my: item,
      slug: makeSlug(item),
      is_active: true,
      sort_order: categories.length + index + 1,
    }));

    const { error } = await supabase.from("categories").insert(rows);

    if (error) alert(error.message);
    else await loadCategories();

    setLoading(false);
  }

  async function toggleActive(item: Category) {
    const { error } = await supabase
      .from("categories")
      .update({ is_active: !item.is_active })
      .eq("id", item.id);

    if (error) {
      alert(error.message);
      return;
    }
    await loadCategories();
  }

  const button = {
    border: 0,
    borderRadius: 9,
    padding: "10px 14px",
    color: "#fff",
    background: "#8f101c",
    fontWeight: 700,
    cursor: "pointer",
  } as const;

  return (
    <main style={{ minHeight: "100vh", padding: "25px 4%", background: "#fffdfb" }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 25 }}>
        <div>
          <small style={{ color: "#b18b38", letterSpacing: 2 }}>PYINSARA / CATEGORIES</small>
          <h1 style={{ color: "#8f101c", fontSize: 27, margin: "8px 0" }}>ကုန်ပစ္စည်း အမျိုးအစားများ</h1>
          <p style={{ color: "#8e7778", fontSize: 13, margin: 0 }}>အမျိုးအစားအသစ်ထည့်ခြင်းနှင့် စီမံခန့်ခွဲခြင်း</p>
        </div>
        <Link href="/" style={{ color: "#8f101c", fontWeight: 700, background: "#fff5dc", padding: "11px 15px", borderRadius: 9 }}>← Dashboard</Link>
      </header>

      <section style={{ background: "#fff", border: "1px solid #eee3dc", borderRadius: 15, padding: 20, marginBottom: 22 }}>
        <h2 style={{ color: "#8f101c", marginTop: 0, fontSize: 18 }}>{editing ? "အမျိုးအစား ပြင်ဆင်ရန်" : "အမျိုးအစား အသစ်ထည့်ရန်"}</h2>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") saveCategory(); }}
            placeholder="အမျိုးအစားအမည် ရိုက်ထည့်ပါ"
            style={{ flex: "1 1 220px", minWidth: 0, padding: 12, border: "1px solid #e8ddd5", borderRadius: 9 }}
          />
          <button onClick={saveCategory} disabled={loading} style={button}>{loading ? "သိမ်းနေသည်..." : editing ? "ပြင်ဆင်သိမ်းမည်" : "ထည့်မည်"}</button>
          {editing && <button onClick={() => { setEditing(null); setName(""); }} style={{ ...button, background: "#76696a" }}>မလုပ်တော့ပါ</button>}
        </div>
        <button onClick={addDefaults} disabled={loading} style={{ ...button, background: "#b58a35", marginTop: 15 }}>
          အခြေခံအမျိုးအစား ၄ မျိုး ထည့်ရန်
        </button>
      </section>

      <section style={{ background: "#fff", border: "1px solid #eee3dc", borderRadius: 15, padding: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 15 }}>
          <h2 style={{ color: "#8f101c", margin: 0, fontSize: 19 }}>အမျိုးအစားစာရင်း</h2>
          <span style={{ color: "#9c8584", fontSize: 12 }}>စုစုပေါင်း {categories.length} မျိုး</span>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 13 }}>
          {categories.map((item) => (
            <article key={item.id} style={{ border: "1px solid #eee3dc", borderRadius: 12, padding: 16, background: "#fffdf9" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <strong style={{ color: "#8f101c", fontSize: 16 }}>{item.name_my}</strong>
                <span style={{ fontSize: 11, color: item.is_active ? "#39734b" : "#a52a35", background: item.is_active ? "#e9f5eb" : "#fff0f0", padding: "5px 8px", borderRadius: 20 }}>
                  {item.is_active ? "အသုံးပြုနေ" : "ပိတ်ထား"}
                </span>
              </div>
              <small style={{ display: "block", color: "#9c8584", marginTop: 8 }}>အစီအစဉ် {item.sort_order}</small>
              <div style={{ display: "flex", gap: 7, flexWrap: "wrap", marginTop: 14 }}>
                <button onClick={() => { setEditing(item.id); setName(item.name_my); window.scrollTo({ top: 0, behavior: "smooth" }); }} style={{ ...button, background: "#b58a35", padding: "8px 11px", fontSize: 12 }}>ပြင်ရန်</button>
                <button onClick={() => toggleActive(item)} style={{ ...button, background: "#5b7185", padding: "8px 11px", fontSize: 12 }}>{item.is_active ? "ပိတ်ရန်" : "ဖွင့်ရန်"}</button>
                <button onClick={() => deleteCategory(item.id)} style={{ ...button, background: "#a52a35", padding: "8px 11px", fontSize: 12 }}>ဖျက်ရန်</button>
              </div>
            </article>
          ))}
          {categories.length === 0 && <p style={{ color: "#9c8584" }}>အမျိုးအစား မရှိသေးပါ။ အပေါ်က ခလုတ်ကိုနှိပ်ပြီး အခြေခံအမျိုးအစား ၄ မျိုး ထည့်နိုင်ပါတယ်။</p>}
        </div>
      </section>

      <footer style={{ textAlign: "center", color: "#a99593", fontSize: 11, padding: 25 }}>© 2026 Pyinsara Shopping System</footer>
    </main>
  );
}
