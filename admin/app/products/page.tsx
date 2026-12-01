"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { supabase } from "../../lib/supabase";

type Product = {
  id: string;
  name_my: string;
  price_mmk: number;
  stock_qty: number;
  image_url: string | null;
};

export default function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [name, setName] = useState("");
  const [price, setPrice] = useState("0");
  const [stock, setStock] = useState("0");
  const [image, setImage] = useState<File | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");

  async function loadProducts() {
    const { data, error } = await supabase
      .from("products")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      alert(error.message);
      return;
    }

    setProducts((data || []) as Product[]);
  }

  useEffect(() => {
    loadProducts();
  }, []);

  function resetForm() {
    setName("");
    setPrice("0");
    setStock("0");
    setImage(null);
    setEditing(null);
    const fileInput = document.getElementById("product-image") as HTMLInputElement | null;
    if (fileInput) fileInput.value = "";
  }

  function editProduct(product: Product) {
    setEditing(product.id);
    setName(product.name_my);
    setPrice(String(product.price_mmk));
    setStock(String(product.stock_qty));
    setImage(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function saveProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!name.trim()) {
      alert("ကုန်ပစ္စည်းအမည် ဖြည့်ပေးပါ");
      return;
    }

    if (Number(price) < 0 || Number(stock) < 0) {
      alert("ဈေးနှုန်းနှင့် လက်ကျန်ပမာဏကို စစ်ဆေးပါ");
      return;
    }

    setLoading(true);

    let imageUrl: string | null = null;

    if (image) {
      const fileName = `${Date.now()}-${image.name.replace(/[^a-zA-Z0-9._-]/g, "-")}`;

      const { error: uploadError } = await supabase.storage
        .from("product-images")
        .upload(fileName, image);

      if (uploadError) {
        alert(uploadError.message);
        setLoading(false);
        return;
      }

      imageUrl = supabase.storage
        .from("product-images")
        .getPublicUrl(fileName).data.publicUrl;
    }

    const values = {
      name_my: name.trim(),
      price_mmk: Number(price),
      stock_qty: Number(stock),
      ...(imageUrl ? { image_url: imageUrl } : {}),
    };

    const result = editing
      ? await supabase.from("products").update(values).eq("id", editing)
      : await supabase.from("products").insert(values);

    if (result.error) {
      alert(result.error.message);
    } else {
      alert(editing ? "ကုန်ပစ္စည်း ပြင်ဆင်ပြီးပါပြီ" : "ကုန်ပစ္စည်း အသစ်ထည့်ပြီးပါပြီ");
      resetForm();
      await loadProducts();
    }

    setLoading(false);
  }

  async function deleteProduct(id: string) {
    if (!window.confirm("ဒီကုန်ပစ္စည်းကို ဖျက်မှာ သေချာပါသလား။")) return;

    const { error } = await supabase
      .from("products")
      .delete()
      .eq("id", id);

    if (error) {
      alert(error.message);
      return;
    }

    alert("ဖျက်ပြီးပါပြီ");
    await loadProducts();
  }

  const money = (value: number) =>
    new Intl.NumberFormat("en-US").format(value) + " Ks";

  const filteredProducts = products.filter((product) =>
    product.name_my.toLowerCase().includes(search.toLowerCase())
  );

  const inputStyle = {
    width: "100%",
    padding: "12px 14px",
    border: "1px solid #e8ddd5",
    borderRadius: 10,
    fontSize: 14,
    marginTop: 7,
    background: "#fff",
  } as const;

  const buttonStyle = {
    padding: "11px 18px",
    border: 0,
    borderRadius: 9,
    background: "#8f101c",
    color: "#fff",
    fontWeight: 700,
    cursor: "pointer",
  } as const;

  return (
    <main style={{ minHeight: "100vh", padding: "24px 4%", background: "#fffdfb" }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 25 }}>
        <div>
          <small style={{ color: "#b18b38", letterSpacing: 2 }}>PYINSARA / INVENTORY</small>
          <h1 style={{ color: "#8f101c", fontSize: 28, margin: "8px 0" }}>ကုန်ပစ္စည်း စီမံခန့်ခွဲမှု</h1>
          <p style={{ color: "#8e7778", margin: 0, fontSize: 13 }}>ကုန်ပစ္စည်းအသစ်ထည့်ခြင်း၊ ပြင်ဆင်ခြင်းနှင့် ဖျက်ခြင်း</p>
        </div>
        <Link href="/" style={{ color: "#8f101c", fontWeight: 700, background: "#fff5dc", padding: "11px 15px", borderRadius: 9 }}>
          ← Dashboard
        </Link>
      </header>

      <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 14, marginBottom: 24 }}>
        <div style={{ background: "#fff", border: "1px solid #eee3dc", borderRadius: 14, padding: 18 }}>
          <small style={{ color: "#887779" }}>ကုန်ပစ္စည်း စုစုပေါင်း</small>
          <h2 style={{ color: "#8f101c", fontSize: 27, margin: "8px 0 0" }}>{products.length}</h2>
        </div>
        <div style={{ background: "#fff", border: "1px solid #eee3dc", borderRadius: 14, padding: 18 }}>
          <small style={{ color: "#887779" }}>လက်ကျန်နည်းသော ပစ္စည်း</small>
          <h2 style={{ color: "#b7791f", fontSize: 27, margin: "8px 0 0" }}>{products.filter((p) => Number(p.stock_qty) <= 5).length}</h2>
        </div>
      </section>

      <section style={{ background: "#fff", border: "1px solid #eee3dc", borderRadius: 15, padding: 20, marginBottom: 25, boxShadow: "0 4px 18px #5a172008" }}>
        <h2 style={{ color: "#8f101c", fontSize: 19, marginTop: 0 }}>
          {editing ? "ကုန်ပစ္စည်း ပြင်ဆင်ရန်" : "ကုန်ပစ္စည်း အသစ်ထည့်ရန်"}
        </h2>

        <form onSubmit={saveProduct} style={{ border: 0, padding: 0, boxShadow: "none" }}>
          <label style={{ display: "block", color: "#725e5d", fontSize: 13, fontWeight: 700 }}>
            ကုန်ပစ္စည်းအမည်
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="ဥပမာ - နနွင်းမှုန့်" style={inputStyle} required />
          </label>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 15, marginTop: 15 }}>
            <label style={{ color: "#725e5d", fontSize: 13, fontWeight: 700 }}>
              ဈေးနှုန်း (MMK)
              <input type="number" min="0" value={price} onChange={(e) => setPrice(e.target.value)} style={inputStyle} required />
            </label>
            <label style={{ color: "#725e5d", fontSize: 13, fontWeight: 700 }}>
              လက်ကျန်ပမာဏ
              <input type="number" min="0" step="0.1" value={stock} onChange={(e) => setStock(e.target.value)} style={inputStyle} required />
            </label>
          </div>

          <label style={{ display: "block", color: "#725e5d", fontSize: 13, fontWeight: 700, marginTop: 15 }}>
            ကုန်ပစ္စည်းပုံ
            <input id="product-image" type="file" accept="image/*" onChange={(e) => setImage(e.target.files?.[0] || null)} style={inputStyle} />
          </label>

          {image && <p style={{ color: "#8f101c", fontSize: 12 }}>ရွေးထားသောပုံ - {image.name}</p>}

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 20 }}>
            <button type="submit" disabled={loading} style={{ ...buttonStyle, opacity: loading ? 0.6 : 1 }}>
              {loading ? "သိမ်းဆည်းနေသည်..." : editing ? "ပြင်ဆင်မှု သိမ်းမည်" : "ကုန်ပစ္စည်း ထည့်မည်"}
            </button>
            {editing && (
              <button type="button" onClick={resetForm} style={{ ...buttonStyle, background: "#76696a" }}>
                မလုပ်တော့ပါ
              </button>
            )}
          </div>
        </form>
      </section>

      <section style={{ background: "#fff", border: "1px solid #eee3dc", borderRadius: 15, padding: 18, boxShadow: "0 4px 18px #5a172008" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
          <div>
            <h2 style={{ color: "#8f101c", margin: 0, fontSize: 19 }}>ကုန်ပစ္စည်းစာရင်း</h2>
            <small style={{ color: "#9c8584" }}>Products Inventory</small>
          </div>
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ပစ္စည်းအမည် ရှာရန်..." style={{ ...inputStyle, width: "min(100%,280px)", margin: 0 }} />
        </div>

        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", minWidth: 650, borderCollapse: "collapse", textAlign: "left" }}>
            <thead>
              <tr style={{ background: "#fff8ed", color: "#806b61", fontSize: 12 }}>
                <th style={{ padding: 13 }}>ပုံ</th>
                <th style={{ padding: 13 }}>ကုန်ပစ္စည်းအမည်</th>
                <th style={{ padding: 13 }}>ဈေးနှုန်း</th>
                <th style={{ padding: 13 }}>လက်ကျန်</th>
                <th style={{ padding: 13 }}>လုပ်ဆောင်ချက်</th>
              </tr>
            </thead>
            <tbody>
              {filteredProducts.length === 0 ? (
                <tr><td colSpan={5} style={{ padding: 25, textAlign: "center", color: "#9c8584" }}>ကုန်ပစ္စည်း မတွေ့ပါ။</td></tr>
              ) : filteredProducts.map((product) => (
                <tr key={product.id} style={{ borderBottom: "1px solid #f1e9e5" }}>
                  <td style={{ padding: 10 }}>
                    {product.image_url ? (
                      <img src={product.image_url} alt={product.name_my} style={{ width: 52, height: 52, objectFit: "cover", borderRadius: 9 }} />
                    ) : (
                      <div style={{ width: 52, height: 52, borderRadius: 9, background: "#fff5dc", display: "grid", placeItems: "center" }}>📦</div>
                    )}
                  </td>
                  <td style={{ padding: 12, fontWeight: 700, color: "#493b3b" }}>{product.name_my}</td>
                  <td style={{ padding: 12, color: "#8f101c", fontWeight: 700 }}>{money(Number(product.price_mmk))}</td>
                  <td style={{ padding: 12 }}>
                    <span style={{ color: Number(product.stock_qty) <= 5 ? "#b7791f" : "#39734b", fontWeight: 700 }}>
                      {product.stock_qty}
                    </span>
                  </td>
                  <td style={{ padding: 12 }}>
                    <div style={{ display: "flex", gap: 7 }}>
                      <button onClick={() => editProduct(product)} style={{ ...buttonStyle, padding: "8px 11px", background: "#b58a35", fontSize: 12 }}>ပြင်ရန်</button>
                      <button onClick={() => deleteProduct(product.id)} style={{ ...buttonStyle, padding: "8px 11px", background: "#a52a35", fontSize: 12 }}>ဖျက်ရန်</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <footer style={{ textAlign: "center", color: "#a99593", fontSize: 11, padding: "25px 0" }}>
        © 2026 Pyinsara Shopping System
      </footer>
    </main>
  );
}
