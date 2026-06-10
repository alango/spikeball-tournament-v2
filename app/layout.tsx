import type { ReactNode } from "react";

export const metadata = {
  title: "Spikeball Tournament",
  description: "Live ratings, matchups, and scoring for a one-day 2v2 tournament.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
