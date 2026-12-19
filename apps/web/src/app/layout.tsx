import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plus-jakarta",
  display: "swap",
});

export const metadata: Metadata = {
  title: "AquaSense — Intelligence That Flows.",
  description:
    "Sense Beyond Sight. AI-assisted drinking water contamination early warning, BIS IS 10500 lab verification, and login-free public water safety transparency.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={plusJakartaSans.variable}>
      <body className="min-h-screen bg-[#F7F8F8] text-[#000000] font-sans antialiased selection:bg-[#C2E8FF] selection:text-[#001E2B]">
        {children}
      </body>
    </html>
  );
}
