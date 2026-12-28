"use client";

import Script from "next/script";
import { GOOGLE_MERCHANT_ID } from "@/lib/shop/google-reviews";

type OptInProps = {
  orderId: string;
  email: string;
  deliveryCountry: string;
  estimatedDeliveryDate: string;
  lang: string;
};

export function GoogleCustomerReviewsOptIn({
  orderId,
  email,
  deliveryCountry,
  estimatedDeliveryDate,
  lang,
}: OptInProps) {
  const payload = JSON.stringify({
    merchant_id: GOOGLE_MERCHANT_ID,
    order_id: orderId,
    email,
    delivery_country: deliveryCountry,
    estimated_delivery_date: estimatedDeliveryDate,
  });

  return (
    <>
      <Script id="google-customer-reviews-setup" strategy="afterInteractive">
        {`
          window.___gcfg = { lang: ${JSON.stringify(lang)} };
          window.renderOptIn = function () {
            window.gapi.load("surveyoptin", function () {
              window.gapi.surveyoptin.render(${payload});
            });
          };
        `}
      </Script>
      <Script
        id="google-customer-reviews-optin"
        src="https://apis.google.com/js/platform.js?onload=renderOptIn"
        strategy="afterInteractive"
      />
    </>
  );
}
