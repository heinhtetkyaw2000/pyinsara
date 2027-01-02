import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { adminUserIds, sendPushToUsers } from "@/lib/push-server";

export const runtime = "nodejs";

/**
 * Best-effort push trigger, called by the client right after it creates a
 * chat message / order / wallet request (or an admin reviews one).
 * The server re-reads the row and verifies the caller owns it, so a client
 * cannot push arbitrary text to arbitrary users.
 *
 * Body: { kind: "chat", messageId }
 *       { kind: "order", orderId }
 *       { kind: "wallet-request" }            (caller's latest pending)
 *       { kind: "wallet-review", requestId }  (admin only)
 * Always 200 for well-formed calls — push must never break the main flow.
 */

const ok = (extra: Record<string, unknown> = {}) =>
  NextResponse.json({ success: true, ...extra });

function preview(message: {
  message_type?: string | null;
  content?: string | null;
}): string {
  const type = message.message_type ?? "text";
  if (type === "image") return "🖼️ ဓာတ်ပုံ ပို့ထားသည်";
  if (type === "video") return "🎬 ဗီဒီယို ပို့ထားသည်";
  if (type === "audio") return "🎤 အသံဖိုင် ပို့ထားသည်";
  if (type === "file") return "📎 ဖိုင် ပို့ထားသည်";
  const text = (message.content ?? "").trim();
  if (text.startsWith("[[sticker:")) return "🦉 စတစ်ကာ ပို့ထားသည်";
  return text.slice(0, 120) || "စာအသစ် ရောက်ထားသည်";
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Login လိုပါသည်။" }, { status: 401 });

    const body = await request.json().catch(() => null);
    const kind = String(body?.kind ?? "");
    const admin = getSupabaseAdmin();

    if (kind === "chat") {
      const messageId = String(body?.messageId ?? "");
      if (!messageId) return ok({ sent: 0 });
      const { data: message } = await admin
        .from("py_community_messages")
        .select("id,room_id,sender_id,message_type,content")
        .eq("id", messageId)
        .maybeSingle();
      if (!message || message.sender_id !== user.id) return ok({ sent: 0 });

      const [{ data: members }, { data: sender }, { data: room }] =
        await Promise.all([
          admin
            .from("py_community_members")
            .select("user_id,is_muted")
            .eq("room_id", message.room_id),
          admin
            .from("profiles")
            .select("full_name,username")
            .eq("id", user.id)
            .maybeSingle(),
          admin
            .from("py_community_rooms")
            .select("title,room_type")
            .eq("id", message.room_id)
            .maybeSingle(),
        ]);
      const recipients = (members ?? [])
        .filter((m) => m.user_id !== user.id && !m.is_muted)
        .map((m) => m.user_id);
      const senderName = sender?.full_name || sender?.username || "ပဉ္စရာ";
      const title =
        room?.room_type === "group" && room?.title
          ? `${room.title} · ${senderName}`
          : senderName;
      const result = await sendPushToUsers(recipients, {
        title,
        body: preview(message),
        url: `/community/rooms/${message.room_id}`,
        tag: `chat-${message.room_id}`,
      });
      return ok(result);
    }

    if (kind === "order") {
      const orderId = String(body?.orderId ?? "");
      if (!orderId) return ok({ sent: 0 });
      const { data: order } = await admin
        .from("orders")
        .select("id,user_id,order_number,customer_name,total_mmk")
        .eq("id", orderId)
        .maybeSingle();
      if (!order) return ok({ sent: 0 });
      const admins = await adminUserIds();
      const callerIsAdmin = admins.includes(user.id);
      if (order.user_id === user.id && !callerIsAdmin) {
        // Customer placed an order → notify admins.
        const result = await sendPushToUsers(admins, {
          title: "🛒 အမှာစာအသစ်",
          body: `${order.customer_name ?? ""} · ${order.order_number ?? ""} · ${Number(order.total_mmk ?? 0).toLocaleString("en-US")} ကျပ်`,
          url: "/admin/orders",
          tag: `order-${order.id}`,
        });
        return ok(result);
      }
      if (callerIsAdmin && order.user_id && order.user_id !== user.id) {
        const result = await sendPushToUsers([order.user_id], {
          title: "📦 အမှာစာ အခြေအနေ",
          body: `အမှာစာ ${order.order_number ?? ""} အခြေအနေ ပြောင်းထားပါသည်။`,
          url: `/orders/${order.id}`,
          tag: `order-${order.id}`,
        });
        return ok(result);
      }
      return ok({ sent: 0 });
    }

    if (kind === "wallet-request") {
      const { data: req } = await admin
        .from("wallet_requests")
        .select("id,request_type,amount_mmk,status,created_at")
        .eq("user_id", user.id)
        .eq("status", "pending")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!req) return ok({ sent: 0 });
      // Only for a just-created request, so replays don't re-notify.
      if (Date.now() - new Date(req.created_at).getTime() > 5 * 60_000) {
        return ok({ sent: 0 });
      }
      const label = req.request_type === "withdraw" ? "ငွေထုတ်" : "ငွေသွင်း";
      const result = await sendPushToUsers(await adminUserIds(), {
        title: "👛 Wallet တောင်းဆိုမှုအသစ်",
        body: `${label} ${Number(req.amount_mmk ?? 0).toLocaleString("en-US")} ကျပ် စစ်ဆေးရန် ရှိပါသည်။`,
        url: "/admin/wallet",
        tag: `wallet-${req.id}`,
      });
      return ok(result);
    }

    if (kind === "wallet-review") {
      const admins = await adminUserIds();
      if (!admins.includes(user.id)) return ok({ sent: 0 });
      const requestId = String(body?.requestId ?? "");
      if (!requestId) return ok({ sent: 0 });
      const { data: req } = await admin
        .from("wallet_requests")
        .select("id,user_id,request_type,amount_mmk,status")
        .eq("id", requestId)
        .maybeSingle();
      if (!req?.user_id) return ok({ sent: 0 });
      const label = req.request_type === "withdraw" ? "ငွေထုတ်" : "ငွေသွင်း";
      const approved = String(req.status ?? "").includes("approv");
      const result = await sendPushToUsers([req.user_id], {
        title: approved ? "✅ Wallet အတည်ပြုပြီး" : "👛 Wallet အခြေအနေ",
        body: `${label} ${Number(req.amount_mmk ?? 0).toLocaleString("en-US")} ကျပ် တောင်းဆိုမှုကို စစ်ဆေးပြီးပါပြီ။`,
        url: "/wallet",
        tag: `wallet-${req.id}`,
      });
      return ok(result);
    }

    return ok({ sent: 0 });
  } catch (error) {
    console.error("Push send failed:", error);
    return ok({ sent: 0 });
  }
}
