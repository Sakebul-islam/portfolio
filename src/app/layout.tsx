import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import "./globals.css";
import Toasts from "@/components/Toasts";
import MotionProvider from "@/components/MotionProvider";
import { getSeo } from "@/lib/seo";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const instrument = Instrument_Serif({
  variable: "--font-instrument",
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
});

/** Site-wide metadata, editable in Admin → Settings → SEO. */
export async function generateMetadata(): Promise<Metadata> {
  const seo = await getSeo();
  const ogTitle = seo.title;
  return {
    metadataBase: new URL(seo.siteUrl),
    title: { default: seo.title, template: "%s — Sakebul Islam" },
    description: seo.description,
    keywords: seo.keywords,
    applicationName: "Sakebul Islam",
    authors: [{ name: "Sakebul Islam", url: seo.siteUrl }],
    creator: "Sakebul Islam",
    publisher: "Sakebul Islam",
    category: "technology",
    alternates: {
      canonical: "/",
      types: { "application/rss+xml": [{ url: "/blog/feed.xml", title: "Sakebul Islam — Blog" }] },
    },
    openGraph: {
      type: "website",
      siteName: "Sakebul Islam",
      locale: "en_US",
      url: "/",
      title: ogTitle,
      description: seo.description,
    },
    twitter: { card: "summary_large_image", title: ogTitle, description: seo.description },
    robots: {
      index: true,
      follow: true,
      googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 },
    },
    verification: {
      ...(seo.google && { google: seo.google }),
      ...(seo.bing && { other: { "msvalidate.01": seo.bing } }),
    },
    formatDetection: { telephone: false, email: false, address: false },
  };
}

export const viewport: Viewport = { themeColor: "#0a0a0b" };

const THEME_SCRIPT = `try{if(localStorage.getItem("theme")==="light"){document.documentElement.dataset.theme="light";var m=document.querySelector('meta[name="theme-color"]');if(m)m.content="#f5f4ef"}}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`dark ${geistSans.variable} ${geistMono.variable} ${instrument.variable} antialiased`}
      suppressHydrationWarning
    >
      <head>
        {/* Applies the saved light/dark choice before the first paint (no flash). Dark is the default. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <MotionProvider>
          {children}
          <Toasts />
        </MotionProvider>
      </body>
    </html>
  );
}
