import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const { identifier, password } = await request.json();

    if (
      typeof identifier !== "string" ||
      typeof password !== "string" ||
      !identifier.trim() ||
      !password ||
      password.length > 128
    ) {
      return NextResponse.json(
        { error: "Login အချက်အလက် မမှန်ပါ။" },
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
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    const authClient = createClient(url, anonKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    const loginId = identifier.trim();

    const [phoneResult, usernameResult] = await Promise.all([
      admin
        .from("profiles")
        .select("id")
        .eq("phone", loginId)
        .maybeSingle(),
      admin
        .from("profiles")
        .select("id")
        .eq("username", loginId.toLowerCase())
        .maybeSingle(),
    ]);

    if (phoneResult.error || usernameResult.error) {
      return NextResponse.json(
        { error: "Login အချက်အလက် စစ်ဆေးမရပါ။" },
        { status: 500 }
      );
    }

    const phoneId = phoneResult.data?.id;
    const usernameId = usernameResult.data?.id;

    if (phoneId && usernameId && phoneId !== usernameId) {
      return NextResponse.json(
        { error: "Username သို့မဟုတ် ဖုန်းနံပါတ်၊ Password မမှန်ပါ။" },
        { status: 401 }
      );
    }

    const userId = phoneId || usernameId;

    if (!userId) {
      return NextResponse.json(
        { error: "Username သို့မဟုတ် ဖုန်းနံပါတ်၊ Password မမှန်ပါ။" },
        { status: 401 }
      );
    }

    const { data: userData, error: userError } =
      await admin.auth.admin.getUserById(userId);

    const email = userData.user?.email;

    if (userError || !email) {
      return NextResponse.json(
        { error: "Username သို့မဟုတ် ဖုန်းနံပါတ်၊ Password မမှန်ပါ။" },
        { status: 401 }
      );
    }

    const { data, error } = await authClient.auth.signInWithPassword({
      email,
      password,
    });

    if (error || !data.session) {
      return NextResponse.json(
        { error: "Username သို့မဟုတ် ဖုန်းနံပါတ်၊ Password မမှန်ပါ။" },
        { status: 401 }
      );
    }

    return NextResponse.json(
      {
        session: data.session,
        user: data.user,
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch {
    return NextResponse.json(
      { error: "Login ပြုလုပ်ရာတွင် အမှားဖြစ်နေပါသည်။" },
      { status: 500 }
    );
  }
}
