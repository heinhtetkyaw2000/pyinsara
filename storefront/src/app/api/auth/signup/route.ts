import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await request.json();

    const fullName = String(body.fullName || "").trim();
    const username = String(body.username || "").trim().toLowerCase();
    const phone = String(body.phone || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const birthday = String(body.birthday || "").trim();
    const password = body.password;

    if (
      !fullName ||
      !/^[a-z0-9_.-]{3,30}$/.test(username) ||
      !phone ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(birthday) ||
      typeof password !== "string" ||
      password.length < 6 ||
      password.length > 128
    ) {
      return NextResponse.json(
        { error: "ဖြည့်သွင်းထားသော အချက်အလက်များကို ပြန်စစ်ပါ။" },
        { status: 400 }
      );
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey =
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!url || !anonKey || !serviceKey) {
      return NextResponse.json(
        { error: "Server configuration မပြည့်စုံပါ။" },
        { status: 500 }
      );
    }

    const admin = createClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const authClient = createClient(url, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const [usernameCheck, phoneCheck] = await Promise.all([
      admin.from("profiles").select("id").eq("username", username).maybeSingle(),
      admin.from("profiles").select("id").eq("phone", phone).maybeSingle(),
    ]);

    if (usernameCheck.error || phoneCheck.error) {
      return NextResponse.json(
        { error: "အကောင့်အချက်အလက် စစ်ဆေးမရပါ။" },
        { status: 500 }
      );
    }

    if (usernameCheck.data) {
      return NextResponse.json(
        { error: "ဒီ Username ကို အသုံးပြုပြီးသား ဖြစ်ပါတယ်။" },
        { status: 409 }
      );
    }

    if (phoneCheck.data) {
      return NextResponse.json(
        { error: "ဒီဖုန်းနံပါတ်ကို အသုံးပြုပြီးသား ဖြစ်ပါတယ်။" },
        { status: 409 }
      );
    }

    const { data, error } = await authClient.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName,
          username,
          phone,
          birthday,
        },
      },
    });

    if (error) {
      const duplicate = /already registered|already exists|duplicate key|unique constraint/i.test(
        error.message
      );

      return NextResponse.json(
        {
          error: duplicate
            ? "Email၊ Username သို့မဟုတ် ဖုန်းနံပါတ် အသုံးပြုပြီးသား ဖြစ်ပါတယ်။"
            : "အကောင့်ဖွင့်မရပါ။ " + error.message,
        },
        { status: duplicate ? 409 : 400 }
      );
    }

    if (!data.session) {
      return NextResponse.json(
        { error: "အကောင့်ဖွင့်ပြီးပါပြီ။ Email အတည်ပြုရန် လိုအပ်နေပါသည်။" },
        { status: 200 }
      );
    }

    return NextResponse.json(
      { session: data.session },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json(
      { error: "အကောင့်ဖွင့်ရာတွင် အမှားဖြစ်နေပါသည်။" },
      { status: 500 }
    );
  }
}
