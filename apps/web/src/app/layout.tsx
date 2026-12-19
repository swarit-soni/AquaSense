import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { SessionProvider } from "@/components/SessionProvider";
import "./globals.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plus-jakarta",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "AquaSense",
    template: "%s | AquaSense",
  },
  description:
    "Water quality monitoring, contamination risk prediction, BIS IS 10500 lab verification, and public water safety data.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={plusJakartaSans.variable}>
      <body className="min-h-screen bg-[#F7F8F8] text-[#0A0A0A] font-sans antialiased selection:bg-[#E3F3FC] selection:text-[#001E2B]">
        <SessionProvider>{children}</SessionProvider>
      </body>
    </html>
  );
}
