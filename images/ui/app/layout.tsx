import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DocMeta - Document Metadata Extractor",
  description: "AI-powered document metadata extraction and Veeva DMS integration",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
