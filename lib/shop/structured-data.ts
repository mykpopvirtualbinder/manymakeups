import { localePath, type Locale } from "@/lib/i18n";
import { site } from "@/lib/site";
import { FREE_SHIPPING_OVER_CENTS, SHIPPING_CENTS } from "./quote";

/** Política publicada: 15 días hábiles y el retorno lo paga la clienta. */
export function merchantReturnPolicy(locale: Locale) {
  return {
    "@type": "MerchantReturnPolicy" as const,
    applicableCountry: "ES",
    returnPolicyCountry: "ES",
    returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
    merchantReturnDays: 15,
    returnMethod: "https://schema.org/ReturnByMail",
    returnFees: "https://schema.org/ReturnFeesCustomerResponsibility",
    refundType: "https://schema.org/FullRefund",
    merchantReturnLink: `${site.url}${localePath(locale, "/devoluciones")}`,
  };
}

export function offerShippingDetails(priceCents: number) {
  const shipping = priceCents > FREE_SHIPPING_OVER_CENTS ? 0 : SHIPPING_CENTS;
  return {
    "@type": "OfferShippingDetails" as const,
    shippingDestination: {
      "@type": "DefinedRegion" as const,
      addressCountry: "ES",
    },
    shippingRate: {
      "@type": "MonetaryAmount" as const,
      value: (shipping / 100).toFixed(2),
      currency: "EUR",
    },
    deliveryTime: {
      "@type": "ShippingDeliveryTime" as const,
      handlingTime: {
        "@type": "QuantitativeValue" as const,
        minValue: 1,
        maxValue: 3,
        unitCode: "DAY",
      },
      transitTime: {
        "@type": "QuantitativeValue" as const,
        minValue: 1,
        maxValue: 5,
        unitCode: "DAY",
      },
    },
  };
}
