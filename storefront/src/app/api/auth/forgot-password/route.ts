import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { normalizePhone } from "@/lib/auth-identity";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";

export const runtime = "nodejs";

/**
 * Customer password-recovery request.
 *
 * Goes through this API route (instead of a direct browser RPC) so it can
 * be rate limited: 5 requests / hour per IP + phone. The response is
 * always the same generic acceptance message, whether or not the phone
 * has an account, so the endpoint cannot be used to probe registered
 * numbers. The actual request is recorded server-side via the existing
 * request_customer_recovery RPC.
 */
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const phone = normalizePhone(String(body.phone ?? ""));

    if (
      !(await checkRateLimit({
        request,
        scope: "forgot-password",
        identifier: phone,
        limit: 5,
        windowSeconds: 3600,
      }))
    ) {
      return rateLimitResponse(3600);
    }

    if (phone.length >= 7) {
      const { error } = await getSupabaseAdmin().rpc(
        "request_customer_recovery",
        { p_phone: phone }
      );
      if (error) {
        // Log server-side only; the client still gets the generic message.
        console.error("request_customer_recovery failed:", error.message);
      }
    }

    return NextResponse.json({
      success: true,
      message:
        "Recovery တောင်းဆိုချက် လက်ခံရရှိပါပြီ။ Admin မှ စစ်ဆေးပေးပါမည်။",
    });
  } catch (error) {
    console.error("Forgot password request failed:", error);
    return NextResponse.json(
      { error: "တောင်းဆိုမှု မအောင်မြင်ပါ။ ပြန်ကြိုးစားပါ။" },
      { status: 500 }
    );
  }
}
