import type { Metadata, Viewport } from "next";
import { Figtree } from "next/font/google";
import "./globals.css";

const figtree = Figtree({ subsets: ["latin"], variable: "--font-figtree" });

export const metadata: Metadata = {
  title: "Twiggy Genie",
  description: "Order food by chatting. Your diet, allergies and budget are always respected.",
};
export const viewport: Viewport = { themeColor: "#0e6239" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={figtree.variable}><body className="font-sans antialiased">{children}</body></html>;
}
