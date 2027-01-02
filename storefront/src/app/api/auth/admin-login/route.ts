import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { normalizePhone, phoneToAuthEmail } from "@/lib/auth-identity";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const supabaseAdmin = getSupabaseAdmin();
    const body = await request.json();
    const phone = normalizePhone(String(body.phone ?? ""));
    const password = String(body.password ?? "");

    // 10 attempts / 10 minutes per IP + phone (fails open pre-SQL).
    if (!(await checkRateLimit({ request, scope: "admin-login", identifier: phone, limit: 10, windowSeconds: 600 }))) {
      return rateLimitResponse(600);
    }

    if (phone.length < 7 || !password) {
      return NextResponse.json({ error: "ဖုန်းနံပါတ် သို့မဟုတ် Password မှားနေပါသည်။" }, { status: 401 });
    }

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("phone")
      .eq("phone", phone)
      .maybeSingle();

    if (!profile?.phone) {
      return NextResponse.json({ error: "ဖုန်းနံပါတ် သို့မဟုတ် Password မှားနေပါသည်။" }, { status: 401 });
    }

    const supabase = await createClient();
    const { error: loginError } = await supabase.auth.signInWithPassword({
      email: phoneToAuthEmail(profile.phone),
      password,
    });

    if (loginError) {
      return NextResponse.json({ error: "ဖုန်းနံပါတ် သို့မဟုတ် Password မှားနေပါသည်။" }, { status: 401 });
    }

    const { data: isAdmin, error: adminError } = await supabase.rpc("is_admin");
    if (adminError || isAdmin !== true) {
      await supabase.auth.signOut();
      return NextResponse.json({ error: "Admin ခွင့်ပြုချက်မရှိပါ။" }, { status: 403 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Admin login failed:", error);
    return NextResponse.json({ error: "Admin Login မအောင်မြင်ပါ။" }, { status: 500 });
  }
}
