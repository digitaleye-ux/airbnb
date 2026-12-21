import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Kyoto Trip Chat",
  description:
    "Day-by-day Kyoto itineraries built from verified stays and experiences, 15–23 Dec 2026.",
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
