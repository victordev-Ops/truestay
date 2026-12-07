import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TrueStay | Find Your Next Home",
  description: "Discover properties, connect with verified agents and find your next home with TrueStay."
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
