import type { Metadata } from "next";
import "./globals.css";
import { Geist, Noto_Sans_Ethiopic } from "next/font/google";
import { cn } from "@/lib/utils";
import { AuthProvider } from "@/providers/auth-provider";
import { ThemeProvider } from "@/providers/theme-provider";
import { LanguageProvider } from "@/providers/language-provider";

const geist = Geist({ subsets: ["latin"], variable: "--font-geist" });
const notoEthiopic = Noto_Sans_Ethiopic({
  subsets: ["ethiopic"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-ethiopic",
});

export const metadata: Metadata = {
  title: "MidwifeConnect",
  description: "Professional Mentoring for Healthcare Practitioners",
};

const initScript = `
(function() {
  try {
    var savedTheme = localStorage.getItem("cbcm_theme") || localStorage.getItem("cbcm_landing_theme");
    if (savedTheme === "dark") {
      document.documentElement.classList.add("dark");
      document.documentElement.style.colorScheme = "dark";
    } else {
      document.documentElement.classList.remove("dark");
      document.documentElement.style.colorScheme = "light";
    }
    var savedLang = localStorage.getItem("cbcm_lang");
    if (savedLang === "am" || savedLang === "en") {
      document.documentElement.lang = savedLang;
    }
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn("font-sans", geist.variable, notoEthiopic.variable)}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: initScript }} />
      </head>
      <body>
        <ThemeProvider>
          <LanguageProvider>
            <AuthProvider>{children}</AuthProvider>
          </LanguageProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}