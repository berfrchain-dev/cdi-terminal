import type { Metadata } from "next";
import { Archivo } from "next/font/google";
import "../styles/globals.css";

// Identity face for navigation and brand headings (not for data, which stays on the
// system face with tabular figures). Self-hosted by next/font, so the CSP stays 'self'.
const archivo = Archivo({
  subsets: ["latin"],
  axes: ["wdth"],
  display: "swap",
  variable: "--font-archivo",
});

export const metadata: Metadata = {
  title: "Gi Terminal",
  description: "Terminal de mercado: juros, câmbio, bolsas e fluxo de capital do Brasil",
  robots: { index: false, follow: false },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" className={archivo.variable}>
      <body>{children}</body>
    </html>
  );
}
