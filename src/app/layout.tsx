import type { Metadata } from "next";
import { Schibsted_Grotesk } from "next/font/google";

import { Providers } from "@/components/providers";

import "./globals.css";

const schibsted = Schibsted_Grotesk({
  variable: "--font-schibsted",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "AI Business Analyst", template: "%s · AI Business Analyst" },
  description: "Ask questions about sales, customers and products. Every number is checked against the data.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${schibsted.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="min-h-full">
        <Providers>
          {children}
        </Providers>
      </body>
    </html>
  );
}
