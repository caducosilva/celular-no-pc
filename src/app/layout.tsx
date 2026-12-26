import type { Metadata } from "next";
import localFont from "next/font/local";

import { BRAND } from "@/lib/brand";

import "./globals.css";

const texto = localFont({
  variable: "--font-texto",
  src: [
    { path: "./fontes/texto.ttf", weight: "400" },
    { path: "./fontes/texto_forte.ttf", weight: "600" },
  ],
});

const titulo = localFont({
  variable: "--font-titulo",
  src: "./fontes/titulo.ttf",
  weight: "700",
});

export const metadata: Metadata = {
  title: `${BRAND.appName} · ${BRAND.name}`,
  description: BRAND.tagline,
  authors: [{ name: BRAND.name, url: BRAND.github }],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" className={`${texto.variable} ${titulo.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
