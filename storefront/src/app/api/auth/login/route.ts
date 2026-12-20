import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { phoneToAuthEmail } from "@/lib/auth-identity";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const supabaseAdmin = getSupabaseAdmin();
    const body = await request.json();
    const customerCode = String(body.customerCode ?? "").trim().toUpperCase();
    const password = String(body.password ?? "");

    if (!/^PY-\d{6,}$/.test(customerCode) || !password) {
      return NextResponse.json({ error: "Customer Code သို့မဟုတ် Password မှားနေပါသည်။" }, { status: 401 });
    }

    const { data: profile, error: profileError } = await supabaseAdmin
      .from("profiles")
      .select("phone")
      .eq("customer_code", customerCode)
      .maybeSingle();

    if (profileError || !profile?.phone) {
      return NextResponse.json({ error: "Customer Code သို့မဟုတ် Password မှားနေပါသည်။" }, { status: 401 });
    }

    const supabase = await createClient();
    const { data: loginData, error: loginError } = await supabase.auth.signInWithPassword({
      email: phoneToAuthEmail(profile.phone),
      password,
    });

    if (loginError || !loginData.user) {
      return NextResponse.json({ error: "Customer Code သို့မဟုတ် Password မှားနေပါသည်။" }, { status: 401 });
    }

    return NextResponse.json({
      success: true,
      mustChangePassword: loginData.user.user_metadata?.must_change_password === true,
    });
  } catch (error) {
    console.error("Customer login failed:", error);
    return NextResponse.json({ error: "Login ဝင်မရပါ။ ပြန်ကြိုးစားပါ။" }, { status: 500 });
  }
}
