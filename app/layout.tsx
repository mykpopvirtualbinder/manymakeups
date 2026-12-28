import type { Metadata } from "next";
import { Cormorant_Garamond, Outfit } from "next/font/google";
import { IntroSplash } from "./components/IntroSplash";
import { SiteDock } from "./components/SiteDock";
import { JsonLd } from "./components/JsonLd";
import { ScrollJump } from "./components/ScrollJump";
import "./globals.css";
import { site } from "@/lib/site";
import { getLocale, getRequestPathname } from "@/lib/i18n/server";
import { getMessages } from "@/lib/i18n/messages";
import { I18nProvider } from "@/lib/i18n/context";
import { Analytics } from "@vercel/analytics/next";
import { GoogleMerchantWidget } from "./components/GoogleMerchantWidget";

const sans = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
});

const serif = Cormorant_Garamond({
  variable: "--font-cormorant",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  style: ["normal", "italic"],
});

const isProduction =
  process.env.VERCEL_ENV === "production" ||
  (!process.env.VERCEL_ENV && process.env.NODE_ENV === "production");

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const messages = getMessages(locale);
  const ogLocale =
    locale === "en" ? "en_GB" : locale === "fr" ? "fr_FR" : "es_ES";

  return {
    metadataBase: new URL(site.url),
    title: {
      default: messages.meta.homeTitle,
      template: "%s | Many Makeups",
    },
    description: messages.meta.homeDescription,
    applicationName: site.name,
    authors: [{ name: site.founder, url: site.url }],
    creator: site.founder,
    publisher: site.legalName,
    category: "beauty",
    keywords: [
      "comprar extensiones de clip",
      "extensiones de pelo natural",
      "extensiones REMY",
      "extensiones de clip España",
      "extensiones luxury",
      "extensiones californianas",
      "tienda extensiones online",
      "maquillaje novia Castellón",
      "maquillaje novia Nules",
      "peinado novia Castellón",
      "maquillaje novio Castellón",
      "maquillaje boda LGTBIQ+ Castellón",
      "maquillaje boda Valencia",
      "maquillaje eventos Castellón",
      "Glitter Bar Castellón",
      "estilista Ana Zarza",
      "Many Makeups",
      "estudio maquillaje Nules",
      "automaquillaje Castellón",
      "cuidado facial Nules",
      "formación maquillaje profesional Castellón",
    ],
    openGraph: {
      type: "website",
      locale: ogLocale,
      url: site.url,
      siteName: site.name,
      title: messages.meta.ogTitle,
      description: messages.meta.homeDescription,
    },
    icons: {
      icon: [
        { url: "/favicon.ico?v=6", sizes: "48x48" },
        { url: "/icon.png?v=6", type: "image/png", sizes: "512x512" },
      ],
      apple: [{ url: "/apple-icon.png?v=6", sizes: "180x180" }],
    },
    twitter: {
      card: "summary_large_image",
      title: messages.meta.ogTitle,
      description: messages.meta.homeDescription,
    },
    robots: isProduction
      ? {
          index: true,
          follow: true,
          googleBot: {
            index: true,
            follow: true,
            "max-image-preview": "large",
            "max-snippet": -1,
            "max-video-preview": -1,
          },
        }
      : { index: false, follow: false },
    verification: {
      google: [
        "yUryoHKWHZ50J3OlnsL85HhHZEH7TRLjI-cSSxc0_x0",
        "CgWFIRTFkN8g2yFyRpThpiTs_mhNU_dMm0IphqpeBFQ",
      ],
    },
  };
}

export const viewport = {
  themeColor: "#f4f1ea",
  viewportFit: "cover",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const locale = await getLocale();
  const messages = getMessages(locale);
  const pathname = await getRequestPathname();
  const skipIntro =
    pathname.startsWith("/area-novia") || pathname.startsWith("/privado");

  return (
    <html
      lang={locale}
      className={`${sans.variable} ${serif.variable} h-full antialiased`}
    >
      <body className="min-h-full font-sans">
        <I18nProvider locale={locale} messages={messages}>
          <JsonLd />
          {skipIntro ? null : <IntroSplash />}
          {children}
          {skipIntro ? null : <SiteDock />}
          {skipIntro ? null : <ScrollJump />}
          {skipIntro ? null : <GoogleMerchantWidget />}
        </I18nProvider>
        <Analytics />
      </body>
    </html>
  );
}
