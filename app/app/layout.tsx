import type { Metadata } from "next";
import { baseOpenGraph, siteDescription, siteName, siteTitle, siteUrl } from "@/lib/site";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: siteUrl,
  title: { default: siteTitle, template: `%s · ${siteName}` },
  description: siteDescription,
  openGraph: { ...baseOpenGraph, title: siteTitle, description: siteDescription },
  twitter: { card: "summary_large_image" },
  // The name under the home screen icon on iPhones (the rest is in app/manifest.ts).
  appleWebApp: { title: siteName },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
