"use client";

import { useEffect, type ReactNode } from "react";
import OwlNotificationListener from "@/components/community/owl-notification-listener";

// Phase 3: apply the locally stored community appearance (theme +
// wallpaper) on every community page, and follow live changes made in
// room settings via the "py-appearance" custom event. Light + owl is the
// default, so nothing changes until the user picks something else.
function applyStoredAppearance() {
  try {
    const theme = localStorage.getItem("py-theme") === "dark" ? "dark" : "light";
    const storedWallpaper = localStorage.getItem("py-wallpaper");
    const wallpaper =
      storedWallpaper === "plain" || storedWallpaper === "gradient"
        ? storedWallpaper
        : "owl";
    document.documentElement.dataset.pyTheme = theme;
    document.documentElement.dataset.pyWallpaper = wallpaper;
  } catch {}
}

export default function CommunityLayout({ children }: { children: ReactNode }) {
  useEffect(() => {
    applyStoredAppearance();
    const onAppearance = (event: Event) => {
      const detail = (
        event as CustomEvent<{ theme: string; wallpaper: string }>
      ).detail;
      if (detail) {
        document.documentElement.dataset.pyTheme = detail.theme;
        document.documentElement.dataset.pyWallpaper = detail.wallpaper;
      }
    };
    window.addEventListener("py-appearance", onAppearance);
    return () => window.removeEventListener("py-appearance", onAppearance);
  }, []);

  return (
    <>
      <OwlNotificationListener />
      {children}
    </>
  );
}
