"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { supabase } from "../../lib/supabase";

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleLogin(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError("");

    const { error: loginError } =
      await supabase.auth.signInWithPassword({ email, password });

    if (loginError) {
      setError("Email သို့မဟုတ် Password မှားနေပါတယ်။");
      setLoading(false);
      return;
    }

    const { data: isAdmin, error: adminError } =
      await supabase.rpc("is_admin");

    if (adminError || isAdmin !== true) {
      await supabase.auth.signOut();
      setError("ဒီအကောင့်မှာ Admin ခွင့်ပြုချက် မရှိပါ။");
      setLoading(false);
      return;
    }

    router.replace("/");
    router.refresh();
  }

  return (
    <main style={{
      minHeight: "100vh", display: "grid", placeItems: "center",
      background: "#fff9f7", padding: 20
    }}>
      <section style={{
        width: "100%", maxWidth: 420, background: "#fff",
        padding: 32, borderRadius: 22, border: "1px solid #eee2df",
        boxShadow: "0 15px 50px #8f101c12"
      }}>
        <div style={{ textAlign: "center", marginBottom: 28 }}>
          <Image
            src="/pyinsara-logo.jpg"
            alt="Pyinsara Logo"
            width={100}
            height={100}
            style={{ objectFit: "contain", margin: "0 auto" }}
          />
          <h1 style={{ color: "#8f101c", margin: "14px 0 4px" }}>
            Pyinsara
          </h1>
          <p style={{ color: "#887b79", margin: 0 }}>
            Admin Control Panel
          </p>
        </div>

        <h2 style={{ color: "#8f101c" }}>Admin Login</h2>
        <p style={{ color: "#887b79", fontSize: 14 }}>
          သင့် Admin အကောင့်ဖြင့် ဝင်ရောက်ပါ။
        </p>

        <form onSubmit={handleLogin}>
          <label style={{ display: "block", margin: "18px 0 7px" }}>
            Email Address
          </label>
          <input
            type="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            required
            autoComplete="username"
            style={fieldStyle}
            placeholder="admin@example.com"
          />

          <label style={{ display: "block", margin: "18px 0 7px" }}>
            Password
          </label>
          <div style={{ display: "flex", gap: 6 }}>
            <input
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={e => setPassword(e.target.value)}
              required
              autoComplete="current-password"
              style={fieldStyle}
              placeholder="Password"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              style={toggleStyle}
            >
              {showPassword ? "Hide" : "Show"}
            </button>
          </div>

          {error && (
            <p style={{ color: "#b42332", fontSize: 14 }}>{error}</p>
          )}

          <button
            type="submit"
            disabled={loading}
            style={{
              width: "100%", marginTop: 24, padding: 14,
              border: 0, borderRadius: 10, color: "#fff",
              background: "#8f101c", fontWeight: 700,
              cursor: "pointer", opacity: loading ? 0.6 : 1
            }}
          >
            {loading ? "ဝင်ရောက်နေသည်..." : "Sign In"}
          </button>
        </form>
        <p style={{
          textAlign: "center", color: "#b18b38",
          fontSize: 12, marginTop: 24
        }}>
          Secure Pyinsara Admin Access
        </p>
      </section>
    </main>
  );
}

const fieldStyle = {
  width: "100%", minWidth: 0, padding: 13,
  border: "1px solid #e6d9d6", borderRadius: 9,
  outlineColor: "#b18b38", background: "#fff"
};

const toggleStyle = {
  border: "1px solid #e6d9d6", borderRadius: 9,
  background: "#fff", padding: "0 10px", color: "#8f101c"
};
