import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Kyoto Trip Chat — Streamed Day Cards",
  description:
    "NDJSON streaming Kyoto itinerary day cards grounded strictly in Kyoto Eval Listings, 14 December 2026 Snapshot.csv.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#F7F7F7] text-[#222222]">
        {children}
      </body>
    </html>
  );
}
