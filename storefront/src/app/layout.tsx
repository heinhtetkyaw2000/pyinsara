import type { Metadata } from "next";
import "./globals.css";
import SiteHeader from "@/components/site-header";
import MobileBottomNav from "@/components/mobile-bottom-nav";
import AppLiveRefresh from "@/components/app-live-refresh";
import AuthGuard from "@/components/auth-guard";
import DeepLinkHandler from "@/components/deep-link-handler";

export const metadata: Metadata = {
  title: "ပဉ္စရာ | Pyinsara",
  description: "ပဉ္စရာ အွန်လိုင်းဈေးဝယ်စနစ်",
  manifest: "/manifest.webmanifest",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="my">
      <body className="min-h-screen bg-[#fffdf9] text-stone-800">
        <AppLiveRefresh />
        <DeepLinkHandler />
        <AuthGuard>
          <SiteHeader />
          {children}
          <MobileBottomNav />
        </AuthGuard>
        <div className="h-20 md:hidden" />
      </body>
    </html>
  );
}
