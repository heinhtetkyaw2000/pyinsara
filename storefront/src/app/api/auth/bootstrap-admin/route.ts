import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { isValidPhone, normalizePhone, phoneToAuthEmail } from "@/lib/auth-identity";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const supabaseAdmin = getSupabaseAdmin();
    const secret = process.env.ADMIN_BOOTSTRAP_SECRET;
    if (!secret) {
      return NextResponse.json({ error: "Admin setup is not configured." }, { status: 503 });
    }

    // 5 attempts / hour per IP, checked before the setup secret so secret
    // guessing is throttled too (fails open pre-SQL).
    if (!(await checkRateLimit({ request, scope: "bootstrap-admin", limit: 5, windowSeconds: 3600 }))) {
      return rateLimitResponse(3600);
    }

    const body = await request.json();
    if (String(body.setupSecret ?? "") !== secret) {
      return NextResponse.json({ error: "ခွင့်ပြုချက်မရှိပါ။" }, { status: 403 });
    }

    const { count, error: countError } = await supabaseAdmin
      .from("admin_users")
      .select("user_id", { count: "exact", head: true });
    if (countError) throw countError;
    if ((count ?? 0) > 0) {
      return NextResponse.json({ error: "Admin အကောင့်ရှိပြီးသားဖြစ်သောကြောင့် Setup ပိတ်ထားပါသည်။" }, { status: 409 });
    }

    const phone = normalizePhone(String(body.phone ?? ""));
    const password = String(body.password ?? "");
    const fullName = String(body.fullName ?? "Pyinsara Admin").trim();

    if (!isValidPhone(phone) || password.length < 8 || password.length > 72) {
      return NextResponse.json({ error: "ဖုန်းနံပါတ်နှင့် Password ကို ပြန်စစ်ပါ။ Password အနည်းဆုံး ၈ လုံးလိုအပ်ပါသည်။" }, { status: 400 });
    }

    const { data: created, error: createError } = await supabaseAdmin.auth.admin.createUser({
      email: phoneToAuthEmail(phone),
      password,
      email_confirm: true,
      user_metadata: { phone, full_name: fullName },
    });
    if (createError) throw createError;

    const { error: adminInsertError } = await supabaseAdmin
      .from("admin_users")
      .insert({ user_id: created.user.id });

    if (adminInsertError) {
      await supabaseAdmin.auth.admin.deleteUser(created.user.id);
      throw adminInsertError;
    }

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("customer_code")
      .eq("id", created.user.id)
      .maybeSingle();

    return NextResponse.json({
      success: true,
      customerCode: profile?.customer_code ?? null,
      message: "Admin အကောင့်ဖန်တီးပြီးပါပြီ။",
    });
  } catch (error) {
    console.error("Admin bootstrap failed:", error);
    return NextResponse.json({ error: "Admin အကောင့်ဖန်တီးမရပါ။ Database နှင့် အချက်အလက်များကို စစ်ဆေးပါ။" }, { status: 500 });
  }
}
