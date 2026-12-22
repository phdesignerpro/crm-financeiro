import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { PwaRegister } from "@/components/pwa";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: { default: "PH Family Finance", template: "%s · PH Family Finance" },
  description: "Gestão financeira pessoal e familiar.",
  applicationName: "PH Family Finance",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Family Finance", statusBarStyle: "default" },
  formatDetection: { telephone: false },
  icons: { icon: "/icon.svg", apple: "/apple-touch-icon.png" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#375AD6" };

// Aplica o tema salvo antes da primeira pintura (evita piscar).
const themeScript = `try{var t=localStorage.getItem("phff-theme");if(t)document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" suppressHydrationWarning className={inter.variable}>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body className="min-h-dvh">{children}<PwaRegister /></body>
    </html>
  );
}
