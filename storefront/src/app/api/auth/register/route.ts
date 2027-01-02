import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { isValidPhone, normalizePhone, phoneToAuthEmail } from "@/lib/auth-identity";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const supabaseAdmin = getSupabaseAdmin();
    const body = await request.json();
    const phone = normalizePhone(String(body.phone ?? ""));
    const password = String(body.password ?? "");
    const fullName = String(body.fullName ?? "").trim();

    // 5 registrations / hour per IP (fails open pre-SQL).
    if (!(await checkRateLimit({ request, scope: "register", limit: 5, windowSeconds: 3600 }))) {
      return rateLimitResponse(3600);
    }

    if (!isValidPhone(phone)) {
      return NextResponse.json({ error: "ဖုန်းနံပါတ် မှန်ကန်စွာ ဖြည့်ပါ။" }, { status: 400 });
    }
    if (password.length < 8) {
      return NextResponse.json({ error: "Password အနည်းဆုံး ၈ လုံး ထည့်ပါ။" }, { status: 400 });
    }
    if (password.length > 72) {
      return NextResponse.json({ error: "Password အရှည်လွန်နေပါသည်။" }, { status: 400 });
    }

    const { data: existing, error: lookupError } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("phone", phone)
      .maybeSingle();

    if (lookupError) throw lookupError;
    if (existing) {
      return NextResponse.json({ error: "ဤဖုန်းနံပါတ်ဖြင့် အကောင့်ရှိပြီးသားပါ။" }, { status: 409 });
    }

    const { data: created, error: createError } = await supabaseAdmin.auth.admin.createUser({
      email: phoneToAuthEmail(phone),
      password,
      email_confirm: true,
      user_metadata: { phone, full_name: fullName || null },
    });

    if (createError) {
      if (/already|registered|duplicate/i.test(createError.message)) {
        return NextResponse.json({ error: "ဤဖုန်းနံပါတ်ဖြင့် အကောင့်ရှိပြီးသားပါ။" }, { status: 409 });
      }
      throw createError;
    }

    const { data: profile, error: profileError } = await supabaseAdmin
      .from("profiles")
      .select("customer_code")
      .eq("id", created.user.id)
      .single();

    if (profileError) {
      await supabaseAdmin.auth.admin.deleteUser(created.user.id);
      throw profileError;
    }

    return NextResponse.json({
      success: true,
      customerCode: profile.customer_code,
      message: "အကောင့်ဖွင့်ခြင်း အောင်မြင်ပါသည်။",
    });
  } catch (error) {
    console.error("Customer registration failed:", error);
    return NextResponse.json({ error: "အကောင့်ဖွင့်မရပါ။ အချက်အလက်များကို ပြန်စစ်ပါ။" }, { status: 500 });
  }
}
