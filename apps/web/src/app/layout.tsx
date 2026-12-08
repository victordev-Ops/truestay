import type { Metadata } from "next";
import "@truestay/design-system/tokens.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "TrueStay | Find Your Next Home",
  description:
    "Discover properties, connect with verified agents, manage inspections and find trusted home services with TrueStay."
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Source+Sans+3:wght@400;500;600;700&family=Space+Grotesk:wght@500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
