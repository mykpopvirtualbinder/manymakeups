"use client";

import Script from "next/script";
import { GOOGLE_MERCHANT_ID } from "@/lib/shop/google-reviews";

declare global {
  interface Window {
    merchantwidget?: {
      start: (options: {
        merchant_id: number;
        position?: "RIGHT_BOTTOM" | "LEFT_BOTTOM";
        region?: string;
        sideMargin?: number;
        bottomMargin?: number;
        mobileSideMargin?: number;
        mobileBottomMargin?: number;
      }) => void;
    };
  }
}

let started = false;

function startWidget() {
  if (started || !window.merchantwidget) return;
  window.merchantwidget.start({
    merchant_id: GOOGLE_MERCHANT_ID,
    position: "RIGHT_BOTTOM",
    region: "ES",
    mobileBottomMargin: 184,
  });
  started = true;
}

export function GoogleMerchantWidget() {
  return (
    <Script
      id="merchantWidgetScript"
      src="https://www.gstatic.com/shopping/merchant/merchantwidget.js"
      strategy="afterInteractive"
      onReady={startWidget}
    />
  );
}
