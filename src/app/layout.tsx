import type { Metadata, Viewport } from "next";
import { Baloo_2, Mukta } from "next/font/google";
import { LanguageProvider } from "@/components/i18n/language-provider";
import { ToastProvider } from "@/components/ui/toast";
import { getRequestLanguage } from "@/lib/i18n/server";
import "./globals.css";

// Both families cover Latin and Devanagari, so Hindi, English and Hinglish
// render consistently.
const baloo = Baloo_2({
  variable: "--font-baloo",
  subsets: ["latin", "devanagari"],
  weight: ["500", "600", "700"],
});

const mukta = Mukta({
  variable: "--font-mukta",
  subsets: ["latin", "devanagari"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: { default: "BoloKhata", template: "%s · BoloKhata" },
  description: "Bolo, aur khata likh jaaye. A voice-first ledger for Indian small businesses.",
  applicationName: "BoloKhata",
};

export const viewport: Viewport = {
  themeColor: "#1f5c4a",
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const lang = await getRequestLanguage();
  return (
    <html
      lang={lang === "en" ? "en-IN" : "hi-IN"}
      className={`${baloo.variable} ${mukta.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <LanguageProvider initial={lang}>
          <ToastProvider>{children}</ToastProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
