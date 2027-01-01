import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// သစ္စာပါရမီ file server မှာ CORS မရှိလို့ Android WebView က PDF ကို
// တိုက်ရိုက်ဖတ်လို့/သိမ်းလို့ မရပါ။ ဒီ proxy က ကိုယ့် domain ကနေပဲ
// stream လုပ်ပေးပြီး Range ကိုလည်း ဆက်ပို့ပေးလို့ pdf.js က
// စာမျက်နှာအလိုက် ခွဲဖတ်နိုင်ပြီး ဖုန်းထဲ download လည်း ရပါတယ်။
const ALLOWED_HOST = "fileapi.thitsarparami.org";

function sanitizeFilename(raw: string | null, upstreamPath: string) {
  const extMatch = upstreamPath.match(/\.(pdf|mp3|m4a|ogg|wav)$/i);
  const ext = extMatch ? `.${extMatch[1].toLowerCase()}` : ".pdf";
  let name = (raw || "")
    .split(/[\\/]/)
    .pop()!
    .replace(/[\u0000-\u001f\u007f"<>|:*?]/g, "")
    .trim()
    .slice(0, 120);
  if (!name) name = `dhamma${ext}`;
  if (!name.toLowerCase().endsWith(ext)) name += ext;
  return name;
}

function contentDisposition(kind: "inline" | "attachment", filename: string) {
  const ascii = filename.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "");
  return `${kind}; filename="${ascii || "dhamma.pdf"}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

async function proxy(request: Request, method: "GET" | "HEAD") {
  const params = new URL(request.url).searchParams;
  const rawUrl = params.get("url") || "";

  let upstream: URL;
  try {
    upstream = new URL(rawUrl);
  } catch {
    return NextResponse.json({ error: "ဖိုင်လိပ်စာ မှားနေပါသည်။" }, { status: 400 });
  }
  if (
    upstream.protocol !== "https:" ||
    upstream.hostname !== ALLOWED_HOST ||
    upstream.username ||
    upstream.password
  ) {
    return NextResponse.json({ error: "ဒီဖိုင်ကို ဖွင့်ခွင့် မရှိပါ။" }, { status: 403 });
  }

  const headers: Record<string, string> = {
    "User-Agent": "Pyinsara/1.0 (dhamma library)",
  };
  const range = request.headers.get("range");
  if (range) headers.Range = range;
  const ifRange = request.headers.get("if-range");
  if (ifRange) headers["If-Range"] = ifRange;

  let response: Response;
  try {
    response = await fetch(upstream, {
      method,
      headers,
      redirect: "follow",
      signal: request.signal,
    });
  } catch {
    return NextResponse.json(
      { error: "ဖိုင်ကို ယူလို့ မရပါ။ အင်တာနက် ပြန်စစ်ပြီး ထပ်ကြိုးစားပါ။" },
      { status: 502 },
    );
  }

  // Redirect နဲ့ တခြား host ရောက်သွားရင် မပို့ပါ။
  try {
    if (response.url && new URL(response.url).hostname !== ALLOWED_HOST) {
      await response.body?.cancel().catch(() => undefined);
      return NextResponse.json({ error: "ဒီဖိုင်ကို ဖွင့်ခွင့် မရှိပါ။" }, { status: 403 });
    }
  } catch {
    // response.url ကို ဖတ်မရရင် ဆက်သွားသည်။
  }

  if (!response.ok && response.status !== 206) {
    await response.body?.cancel().catch(() => undefined);
    return NextResponse.json(
      { error: "ဖိုင်ကို ယူလို့ မရပါ။ ခဏနေမှ ထပ်ကြိုးစားပါ။" },
      { status: response.status === 404 ? 404 : 502 },
    );
  }

  const download = params.get("download") === "1";
  const filename = sanitizeFilename(params.get("filename"), upstream.pathname);
  const out = new Headers();
  const passthrough = [
    "content-type",
    "content-length",
    "content-range",
    "accept-ranges",
    "etag",
    "last-modified",
  ];
  for (const key of passthrough) {
    const value = response.headers.get(key);
    if (value) out.set(key, value);
  }
  if (!out.has("content-type")) {
    out.set(
      "content-type",
      filename.endsWith(".mp3") ? "audio/mpeg" : "application/pdf",
    );
  }
  if (!out.has("accept-ranges")) out.set("accept-ranges", "bytes");
  out.set(
    "content-disposition",
    contentDisposition(download ? "attachment" : "inline", filename),
  );
  out.set("cache-control", "public, max-age=86400");
  out.set("x-content-type-options", "nosniff");

  return new Response(method === "HEAD" ? null : response.body, {
    status: response.status,
    headers: out,
  });
}

export function GET(request: Request) {
  return proxy(request, "GET");
}

export function HEAD(request: Request) {
  return proxy(request, "HEAD");
}
