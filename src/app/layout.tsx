import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Navbar } from "@/components/Navbar";
import "./globals.css";

export const metadata: Metadata = {
  title: "Skapi - Pelacak SKK & Asisten SKPI USK",
  description:
    "Pelacak SKK, leaderboard terverifikasi, dan asisten pengisian SKPI untuk mahasiswa Universitas Syiah Kuala.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="id">
      <body>
        <Navbar />
        <main className="page-container">{children}</main>
      </body>
    </html>
  );
}
