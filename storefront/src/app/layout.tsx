import type { Metadata } from "next";
import "./globals.css";
import SiteHeader from "@/components/site-header";
import SiteFooter from "@/components/site-footer";
import MobileBottomNav from "@/components/mobile-bottom-nav";

export const metadata: Metadata = {
  title: "ပဉ္စရာ | Pyinsara",
  description: "ပဉ္စရာ အွန်လိုင်းဈေးဝယ်စနစ်",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="my">
      <body className="min-h-screen bg-[#fffdf9] text-stone-800">
        <SiteHeader />
        {children}
        <SiteFooter />
        <MobileBottomNav />
        <div className="h-20 md:hidden" />
      </body>
    </html>
  );
}
