export type ReceiptImageItem = {
  name: string;
  detail?: string;
  amount: string;
};

export type ReceiptImageLine = {
  label: string;
  value: string;
  bold?: boolean;
  danger?: boolean;
};

export type ReceiptImageData = {
  title: string;
  subtitle: string;
  metaLines: string[];
  items: ReceiptImageItem[];
  summaryLines: ReceiptImageLine[];
  qrSvg?: SVGSVGElement | null;
  qrCaption?: string;
  footer?: string;
  fileName: string;
};

const FONT = 'system-ui, "Noto Sans Myanmar", "Myanmar Text", sans-serif';
const WIDTH = 720;
const PAGE_PADDING = 36;
const CARD_PADDING = 42;
const CONTENT_WIDTH = WIDTH - PAGE_PADDING * 2 - CARD_PADDING * 2;
const AMOUNT_WIDTH = 190;
const ITEM_NAME_WIDTH = CONTENT_WIDTH - AMOUNT_WIDTH - 24;

function graphemes(text: string): string[] {
  const Segmenter = (Intl as unknown as {
    Segmenter?: new (
      locales?: string | string[],
      options?: { granularity: "grapheme" },
    ) => { segment: (value: string) => Iterable<{ segment: string }> };
  }).Segmenter;
  if (Segmenter) {
    return Array.from(new Segmenter("my", { granularity: "grapheme" }).segment(text), (part) => part.segment);
  }
  return Array.from(text);
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];

  for (const paragraph of String(text || "").split("\n")) {
    if (!paragraph.trim()) {
      lines.push("");
      continue;
    }

    let line = "";
    const pushLine = () => {
      if (line.trim()) lines.push(line.trim());
      line = "";
    };

    for (const word of paragraph.split(/(\s+)/)) {
      if (!word) continue;
      if (/^\s+$/.test(word)) {
        if (line && ctx.measureText(`${line} `).width <= maxWidth) line += " ";
        continue;
      }

      const candidate = line ? `${line}${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        line = candidate;
        continue;
      }

      pushLine();
      if (ctx.measureText(word).width <= maxWidth) {
        line = word;
        continue;
      }

      // Long Burmese names may have no spaces; break them by grapheme.
      for (const part of graphemes(word)) {
        if (line && ctx.measureText(line + part).width > maxWidth) pushLine();
        line += part;
      }
    }
    pushLine();
  }

  return lines.length ? lines : [""];
}

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function dashedLine(ctx: CanvasRenderingContext2D, x: number, y: number, width: number) {
  ctx.save();
  ctx.strokeStyle = "#dfcfad";
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 7]);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + width, y);
  ctx.stroke();
  ctx.restore();
}

async function loadQrImage(svg?: SVGSVGElement | null): Promise<HTMLImageElement | null> {
  if (!svg) return null;
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", "440");
  clone.setAttribute("height", "440");
  const markup = new XMLSerializer().serializeToString(clone);
  const url = URL.createObjectURL(new Blob([markup], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("QR image load failed"));
      image.src = url;
    });
    return image;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Receipt image could not be created"));
    }, "image/png");
  });
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function saveReceiptImage(data: ReceiptImageData): Promise<"shared" | "downloaded"> {
  try {
    await document.fonts?.ready;
  } catch {
    // System Burmese font is still used if Font Loading API is unavailable.
  }

  const measureCanvas = document.createElement("canvas");
  const measure = measureCanvas.getContext("2d");
  if (!measure) throw new Error("Canvas is not available");

  measure.font = `400 25px ${FONT}`;
  const metaLines = data.metaLines.flatMap((line) => wrapText(measure, line, CONTENT_WIDTH));

  measure.font = `600 27px ${FONT}`;
  const preparedItems = data.items.map((item) => {
    const nameLines = wrapText(measure, item.name, ITEM_NAME_WIDTH);
    measure.font = `400 22px ${FONT}`;
    const detailLines = item.detail ? wrapText(measure, item.detail, ITEM_NAME_WIDTH) : [];
    measure.font = `600 27px ${FONT}`;
    return { ...item, nameLines, detailLines };
  });

  measure.font = `400 25px ${FONT}`;
  const preparedSummary = data.summaryLines.map((line) => ({
    ...line,
    labelLines: wrapText(measure, line.label, ITEM_NAME_WIDTH),
  }));

  const qrImage = await loadQrImage(data.qrSvg);
  const headerHeight = 132;
  const metaHeight = metaLines.length * 36;
  const itemsHeight = preparedItems.reduce(
    (sum, item) => sum + item.nameLines.length * 36 + item.detailLines.length * 30 + 18,
    0,
  );
  const summaryHeight = preparedSummary.reduce(
    (sum, line) => sum + Math.max(1, line.labelLines.length) * (line.bold ? 42 : 36) + 6,
    0,
  );
  const qrHeight = qrImage ? 292 : 0;
  const height =
    PAGE_PADDING * 2 +
    headerHeight +
    34 +
    metaHeight +
    30 +
    Math.max(itemsHeight, 54) +
    30 +
    summaryHeight +
    qrHeight +
    76;

  const scale = 2;
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH * scale;
  canvas.height = Math.ceil(height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available");
  ctx.scale(scale, scale);
  ctx.textBaseline = "top";

  // Cream page and white receipt card.
  ctx.fillStyle = "#fff7e8";
  ctx.fillRect(0, 0, WIDTH, height);
  ctx.save();
  ctx.shadowColor = "rgba(84, 21, 34, 0.16)";
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  roundedRect(ctx, PAGE_PADDING, PAGE_PADDING, WIDTH - PAGE_PADDING * 2, height - PAGE_PADDING * 2, 28);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.restore();
  roundedRect(ctx, PAGE_PADDING, PAGE_PADDING, WIDTH - PAGE_PADDING * 2, height - PAGE_PADDING * 2, 28);
  ctx.strokeStyle = "#c9a86a";
  ctx.lineWidth = 2;
  ctx.setLineDash([9, 7]);
  ctx.stroke();
  ctx.setLineDash([]);

  const cardX = PAGE_PADDING;
  const cardWidth = WIDTH - PAGE_PADDING * 2;
  const x = cardX + CARD_PADDING;
  const right = x + CONTENT_WIDTH;

  // Maroon header, clipped to the card's rounded top corners.
  ctx.save();
  roundedRect(ctx, cardX, PAGE_PADDING, cardWidth, headerHeight + 28, 28);
  ctx.clip();
  ctx.fillStyle = "#541522";
  ctx.fillRect(cardX, PAGE_PADDING, cardWidth, headerHeight);
  ctx.fillStyle = "#e2c17d";
  ctx.fillRect(cardX, PAGE_PADDING + headerHeight - 5, cardWidth, 5);
  ctx.restore();

  ctx.textAlign = "center";
  ctx.fillStyle = "#e2c17d";
  ctx.font = `800 46px ${FONT}`;
  ctx.fillText(data.title, WIDTH / 2, PAGE_PADDING + 24);
  ctx.fillStyle = "#fff7e8";
  ctx.font = `600 27px ${FONT}`;
  ctx.fillText(data.subtitle, WIDTH / 2, PAGE_PADDING + 82);

  let y = PAGE_PADDING + headerHeight + 34;
  ctx.textAlign = "left";
  ctx.fillStyle = "#5f5148";
  ctx.font = `400 25px ${FONT}`;
  for (const line of metaLines) {
    ctx.fillText(line, x, y);
    y += 36;
  }

  y += 14;
  dashedLine(ctx, x, y, CONTENT_WIDTH);
  y += 24;

  if (!preparedItems.length) {
    ctx.fillStyle = "#78685d";
    ctx.font = `400 25px ${FONT}`;
    ctx.fillText("ပစ္စည်းစာရင်း မရှိပါ", x, y);
    y += 54;
  } else {
    for (const item of preparedItems) {
      ctx.fillStyle = "#2d211d";
      ctx.font = `600 27px ${FONT}`;
      item.nameLines.forEach((line, index) => {
        ctx.textAlign = "left";
        ctx.fillText(line, x, y + index * 36);
      });
      ctx.textAlign = "right";
      ctx.fillStyle = "#74121b";
      ctx.font = `700 27px ${FONT}`;
      ctx.fillText(item.amount, right, y);
      y += item.nameLines.length * 36;

      if (item.detailLines.length) {
        ctx.textAlign = "left";
        ctx.fillStyle = "#78685d";
        ctx.font = `400 22px ${FONT}`;
        for (const line of item.detailLines) {
          ctx.fillText(line, x, y);
          y += 30;
        }
      }
      y += 18;
    }
  }

  y += 6;
  dashedLine(ctx, x, y, CONTENT_WIDTH);
  y += 24;

  for (const line of preparedSummary) {
    const lineHeight = line.bold ? 42 : 36;
    ctx.textAlign = "left";
    ctx.fillStyle = line.danger ? "#b91c1c" : "#3c2d28";
    ctx.font = `${line.bold ? 800 : 400} ${line.bold ? 30 : 25}px ${FONT}`;
    line.labelLines.forEach((label, index) => ctx.fillText(label, x, y + index * lineHeight));
    ctx.textAlign = "right";
    ctx.fillStyle = line.danger ? "#b91c1c" : line.bold ? "#991b25" : "#3c2d28";
    ctx.fillText(line.value, right, y);
    y += Math.max(1, line.labelLines.length) * lineHeight + 6;
  }

  if (qrImage) {
    y += 18;
    const qrSize = 220;
    const qrX = (WIDTH - qrSize) / 2;
    roundedRect(ctx, qrX - 14, y - 14, qrSize + 28, qrSize + 28, 18);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.strokeStyle = "#eadfc8";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.drawImage(qrImage, qrX, y, qrSize, qrSize);
    y += qrSize + 24;
    if (data.qrCaption) {
      ctx.textAlign = "center";
      ctx.fillStyle = "#78685d";
      ctx.font = `400 22px ${FONT}`;
      ctx.fillText(data.qrCaption, WIDTH / 2, y);
      y += 30;
    }
  }

  y += 18;
  ctx.textAlign = "center";
  ctx.fillStyle = "#74121b";
  ctx.font = `700 27px ${FONT}`;
  ctx.fillText(data.footer || "ကျေးဇူးတင်ပါသည်။", WIDTH / 2, y);

  const blob = await canvasToBlob(canvas);
  const safeName = data.fileName.replace(/[\\/:*?"<>|]+/g, "-").replace(/\.png$/i, "") + ".png";
  const file = new File([blob], safeName, { type: "image/png" });

  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ title: `${data.title} ${data.subtitle}`, files: [file] });
      return "shared";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "shared";
      // Fall through to a normal PNG download.
    }
  }

  downloadBlob(blob, safeName);
  return "downloaded";
}
