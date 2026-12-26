import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Geist_Mono, Nunito } from "next/font/google";
import "./globals.css";
import AppShell from "@/components/AppShell";

const nunito = Nunito({ variable: "--font-nunito", subsets: ["latin", "latin-ext"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Gentag",
  description: "Learn a language by repeating real texts until they're yours.",
  appleWebApp: { capable: true, title: "Gentag", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fffdf8" },
    { media: "(prefers-color-scheme: dark)", color: "#15161b" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${nunito.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full">
        {/* Everything below depends on the signed-in user, so it renders at runtime. */}
        <Suspense fallback={null}>
          <AppShell>{children}</AppShell>
        </Suspense>
      </body>
    </html>
  );
}
