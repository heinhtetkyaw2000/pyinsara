import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function runAutoDeliver(request: Request) {
  const secret = process.env.CRON_SECRET;

  if (!secret) {
    return NextResponse.json(
      { error: "CRON_SECRET is missing" },
      { status: 500 }
    );
  }

  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const cutoff = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();

    const { data: orders, error: fetchError } = await supabase
      .from("orders")
      .select("id, payment_method")
      .eq("status", "shipped")
      .not("shipped_at", "is", null)
      .lte("shipped_at", cutoff);

    if (fetchError) throw fetchError;

    let delivered = 0;
    const failures: string[] = [];

    for (const order of orders || []) {
      const method = String(order.payment_method || "").trim().toLowerCase();

      const values: Record<string, string> = {
        status: "delivered",
      };

      if (method === "cod" || method === "cash on delivery") {
        values.payment_status = "paid";
      }

      const { data, error } = await supabase
        .from("orders")
        .update(values)
        .eq("id", order.id)
        .eq("status", "shipped")
        .lte("shipped_at", cutoff)
        .select("id")
        .maybeSingle();

      if (error) {
        failures.push(`${order.id}: ${error.message}`);
      } else if (data) {
        delivered++;
      }
    }

    return NextResponse.json({
      success: failures.length === 0,
      delivered,
      checked: orders?.length || 0,
      failures,
    }, { status: failures.length ? 500 : 200 });

  } catch (error) {
    return NextResponse.json({
      error: error instanceof Error ? error.message : "Auto delivery failed",
    }, { status: 500 });
  }
}

export async function POST(request: Request) {
  return runAutoDeliver(request);
}

export async function GET(request: Request) {
  return runAutoDeliver(request);
}
