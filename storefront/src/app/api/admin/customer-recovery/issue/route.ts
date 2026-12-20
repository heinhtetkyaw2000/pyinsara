import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const sessionClient = await createClient();
    const { data: { user } } = await sessionClient.auth.getUser();
    if (!user) return NextResponse.json({ error: "Login ဝင်ထားခြင်း မရှိပါ။" }, { status: 401 });

    const admin = getSupabaseAdmin();
    const { data: adminRow } = await admin.from("admin_users").select("user_id").eq("user_id", user.id).maybeSingle();
    if (!adminRow) return NextResponse.json({ error: "Admin ခွင့်ပြုချက် မရှိပါ။" }, { status: 403 });

    const body = await request.json();
    const requestId = String(body.requestId || "");
    if (!requestId) return NextResponse.json({ error: "Recovery တောင်းဆိုချက် မမှန်ပါ။" }, { status: 400 });

    const { data: recovery, error: recoveryError } = await admin
      .from("customer_recovery_requests").select("id,phone,status")
      .eq("id", requestId).eq("status", "approved").maybeSingle();
    if (recoveryError || !recovery) return NextResponse.json({ error: "အတည်ပြုပြီးသော Recovery တောင်းဆိုချက် မတွေ့ပါ။" }, { status: 404 });

    const { data: profile, error: profileError } = await admin.from("profiles")
      .select("id,phone,customer_code").eq("phone", recovery.phone).maybeSingle();
    if (profileError || !profile?.id) return NextResponse.json({ error: "Customer အကောင့် မတွေ့ပါ။" }, { status: 404 });

    const { data: authUserResult, error: authUserError } = await admin.auth.admin.getUserById(profile.id);
    if (authUserError || !authUserResult.user) return NextResponse.json({ error: "Customer Auth အကောင့် မတွေ့ပါ။" }, { status: 404 });

    const temporaryPassword = `Py${randomBytes(7).toString("hex")}!`;
    const { error: passwordError } = await admin.auth.admin.updateUserById(profile.id, {
      password: temporaryPassword,
      user_metadata: { ...authUserResult.user.user_metadata, must_change_password: true },
    });
    if (passwordError) return NextResponse.json({ error: passwordError.message }, { status: 500 });

    const { error: updateError } = await admin.from("customer_recovery_requests")
      .update({ status: "completed", reviewed_at: new Date().toISOString(), admin_note: "ယာယီ Password ထုတ်ပေးပြီးပါပြီ။" })
      .eq("id", requestId);
    if (updateError) return NextResponse.json({ error: "Password ထုတ်ပေးပြီးသော်လည်း Recovery မှတ်တမ်း မပြင်နိုင်ပါ။ Admin မှ စစ်ဆေးပါ။" }, { status: 500 });

    return NextResponse.json({ success: true, customerCode: profile.customer_code, temporaryPassword });
  } catch (error) {
    console.error("Issue temporary customer password failed:", error);
    return NextResponse.json({ error: "ယာယီ Password ထုတ်မရပါ။" }, { status: 500 });
  }
}
