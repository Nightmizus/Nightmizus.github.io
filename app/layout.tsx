import type { Metadata, Viewport } from "next";
import "./globals.css";
import portrait from "./portrait.generated.json";

export const metadata: Metadata = {
  metadataBase: new URL("https://mizusumi.com"),
  title: "Mizusumi / 水澄Mizu",
  description: "Personal website of Mizusumi: AI research, software, and projects.",
  icons: {
    icon: portrait.iconSrc,
    apple: portrait.iconSrc,
  },
  openGraph: {
    title: "Mizusumi / 水澄Mizu",
    description: "AI researcher, full stack developer, and high school student.",
    url: "https://mizusumi.com",
    siteName: "Mizusumi / 水澄Mizu",
    locale: "en_US",
    type: "website",
  },
  twitter: {
    card: "summary",
    title: "Mizusumi / 水澄Mizu",
    description: "AI researcher, full stack developer, and high school student.",
  },
};

export const viewport: Viewport = {
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#010409" },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
