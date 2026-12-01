import type { Metadata } from "next";
import "./style.css";
import AdminGuard from "./components/AdminGuard";

export const metadata: Metadata = {
  title: "Pyinsara Admin",
  description: "Pyinsara Shopping Management",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="my">
      <body>
        <AdminGuard>{children}</AdminGuard>
      </body>
    </html>
  );
}
