"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { safeAppPath } from "@/lib/notification-link";

/**
 * Phone notification / deep-link routing:
 * - Service worker postMessage after notificationclick (app already open)
 * - Capacitor App appUrlOpen + launch URL (Android notification / link tap)
 * No @capacitor/app dependency needed: use the native bridge if present.
 */
export default function DeepLinkHandler() {
  const router = useRouter();

  useEffect(() => {
    const go = (raw: unknown) => {
      const path = safeAppPath(raw);
      if (path) router.push(path);
    };

    const onSwMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; url?: string } | null;
      if (data?.type === "pyinsara-navigate") go(data.url);
    };
    navigator.serviceWorker?.addEventListener("message", onSwMessage);

    let removeAppListener: (() => void) | undefined;
    const capacitor = (window as unknown as {
      Capacitor?: {
        Plugins?: {
          App?: {
            addListener?: (
              event: string,
              cb: (data: { url?: string }) => void
            ) => Promise<{ remove: () => void }> | { remove: () => void };
            getLaunchUrl?: () => Promise<{ url?: string } | undefined>;
          };
        };
      };
    }).Capacitor;
    const app = capacitor?.Plugins?.App;
    if (app?.addListener) {
      const handle = app.addListener("appUrlOpen", (data) => go(data?.url));
      void Promise.resolve(handle).then((h) => {
        removeAppListener = () => h?.remove?.();
      }).catch(() => {});
    }
    if (app?.getLaunchUrl) {
      void app.getLaunchUrl().then((r) => {
        // Only route a real deep link, not the plain home launch.
        const path = safeAppPath(r?.url);
        if (path && path !== "/") router.push(path);
      }).catch(() => {});
    }

    return () => {
      navigator.serviceWorker?.removeEventListener("message", onSwMessage);
      removeAppListener?.();
    };
  }, [router]);

  return null;
}
