import type { Metadata } from "next";
import { Be_Vietnam_Pro } from "next/font/google";
import "./globals.css";

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-be-vietnam-pro",
});

export const metadata: Metadata = {
  title: "NTH Bang Chiến — Leader Dashboard",
  description: "Hệ thống quản lý đội hình Bang Chiến & Scrim Nghịch Thủy Hàn",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" className={beVietnamPro.variable}>
      <body className={`${beVietnamPro.className} min-h-screen overflow-x-hidden bg-[#0f1117] text-gray-100 antialiased`}>
        {children}
      </body>
    </html>
  );
}
