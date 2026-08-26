import type { ReactNode } from "react";
import "./globals.css";
import { Nav } from "./_components/Nav";

export const metadata = {
  title: "Spikeball Tournament",
  description: "Live ratings, matchups, and scoring for a one-day 2v2 tournament.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-gradient-to-b from-amber-50 via-sky-50 to-sky-100 bg-fixed text-slate-900 antialiased">
        <Nav />
        <main className="mx-auto max-w-2xl px-4 py-5">{children}</main>
      </body>
    </html>
  );
}
