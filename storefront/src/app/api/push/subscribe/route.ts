import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";

/**
 * Stores a Web Push subscription for the signed-in user.
 * Table: push_subscriptions (supabase/migrations/202701020001_p0_security.sql).
 * Before that SQL runs, returns 501 instead of a 500 so the client can
 * treat push as "not ready yet".
 */

function isTableMissing(error: { code?: string; message?: string }): boolean {
  return (
    error.code === "42P01" || // undefined_table
    error.code === "PGRST205" || // table not in PostgREST schema cache
    /push_subscriptions/.test(error.message ?? "")
  );
}

function notReadyResponse() {
  return NextResponse.json(
    { error: "Push notification မရသေးပါ။" },
    { status: 501 }
  );
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json(
        { error: "Login ဝင်ပြီးမှ လုပ်ဆောင်ပါ။" },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => null);
    const endpoint = String(body?.endpoint ?? "");
    const p256dh = String(body?.keys?.p256dh ?? "");
    const auth = String(body?.keys?.auth ?? "");
    let endpointUrl: URL;
    try {
      endpointUrl = new URL(endpoint);
    } catch {
      return NextResponse.json({ error: "Subscription မမှန်ပါ။" }, { status: 400 });
    }
    if (endpointUrl.protocol !== "https:" || !p256dh || !auth) {
      return NextResponse.json({ error: "Subscription မမှန်ပါ။" }, { status: 400 });
    }

    // Service role upsert: an endpoint previously registered to another
    // user on this device is reassigned to the current user.
    const { error } = await getSupabaseAdmin()
      .from("push_subscriptions")
      .upsert(
        {
          user_id: user.id,
          endpoint,
          p256dh,
          auth,
          user_agent: request.headers.get("user-agent"),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "endpoint" }
      );

    if (error) {
      if (isTableMissing(error)) return notReadyResponse();
      console.error("Push subscribe failed:", error.message);
      return NextResponse.json(
        { error: "Push notification စာရင်းသွင်းမရပါ။" },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Push subscribe failed:", error);
    return NextResponse.json(
      { error: "Push notification စာရင်းသွင်းမရပါ။" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json(
        { error: "Login ဝင်ပြီးမှ လုပ်ဆောင်ပါ။" },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => null);
    const endpoint = String(body?.endpoint ?? "");
    if (!endpoint) {
      return NextResponse.json({ error: "Subscription မမှန်ပါ။" }, { status: 400 });
    }

    const { error } = await getSupabaseAdmin()
      .from("push_subscriptions")
      .delete()
      .eq("endpoint", endpoint)
      .eq("user_id", user.id);

    if (error) {
      if (isTableMissing(error)) return notReadyResponse();
      console.error("Push unsubscribe failed:", error.message);
      return NextResponse.json(
        { error: "Push notification ဖြုတ်မရပါ။" },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Push unsubscribe failed:", error);
    return NextResponse.json(
      { error: "Push notification ဖြုတ်မရပါ။" },
      { status: 500 }
    );
  }
}
