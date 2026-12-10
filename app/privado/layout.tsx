import { AreaShell } from "@/app/components/AreaShell";
import { AddToHomeScreen } from "@/app/components/portal/AddToHomeScreen";
import { AppBadge } from "@/app/components/portal/AppBadge";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: {
    default: "Estudio",
    template: "%s · Many Makeups Estudio",
  },
  robots: { index: false, follow: false },
  manifest: "/privado/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Estudio",
    statusBarStyle: "default",
  },
  icons: {
    icon: [
      { url: "/privado/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/privado/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/privado/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#f4f1ea",
};

export default function PrivateAreaLayout({ children }: { children: ReactNode }) {
  return (
    <AreaShell>
      {children}
      <AppBadge />
      <AddToHomeScreen />
    </AreaShell>
  );
}
