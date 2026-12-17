import type { Metadata } from "next";
import { JetBrains_Mono, Noto_Sans_Thai, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const sans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const thai = Noto_Sans_Thai({
  subsets: ["thai"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-thai",
  display: "swap",
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "LeafAuth — Drop-in Auth-as-a-Service",
  description:
    "Firebase-style authentication with Leaflet-style single-script embeddability. Multi-tenant PostgreSQL, RS256 JWKS, Magic OTP, and Social OAuth.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${sans.variable} ${thai.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
