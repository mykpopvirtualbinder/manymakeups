import { getLocale, getMessages, localePath } from "@/lib/i18n";
import { merchantReturnPolicy } from "@/lib/shop/structured-data";
import { services, site } from "@/lib/site";

export async function JsonLd() {
  const locale = await getLocale();
  const t = getMessages(locale);
  const graph = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": ["BeautySalon", "HairSalon", "HealthAndBeautyBusiness"],
        "@id": `${site.url}/#salon`,
        name: site.name,
        alternateName: site.legalName,
        url: site.url,
        logo: `${site.url}${site.logo}`,
        image: [
          `${site.url}/photos/ana/corporativa.jpg`,
          `${site.url}${site.logo}`,
        ],
        email: site.email,
        telephone: site.phone,
        description: t.meta.homeDescription,
        foundingDate: String(site.founded),
        priceRange: "€€",
        currenciesAccepted: "EUR",
        paymentAccepted: "Cash, Credit Card, Debit Card",
        areaServed: [
          { "@type": "City", name: site.city },
          { "@type": "AdministrativeArea", name: site.region },
          { "@type": "AdministrativeArea", name: site.autonomousCommunity },
          { "@type": "AdministrativeArea", name: "Valencia" },
        ],
        address: {
          "@type": "PostalAddress",
          streetAddress: site.streetAddress,
          postalCode: site.postalCode,
          addressLocality: site.city,
          addressRegion: site.region,
          addressCountry: site.country,
        },
        geo: {
          "@type": "GeoCoordinates",
          latitude: site.geo.latitude,
          longitude: site.geo.longitude,
        },
        hasMap: site.googleReviewsUrl,
        openingHoursSpecification: site.openingHours.map((slot) => ({
          "@type": "OpeningHoursSpecification",
          dayOfWeek: slot.days,
          opens: slot.opens,
          closes: slot.closes,
        })),
        aggregateRating: {
          "@type": "AggregateRating",
          ratingValue: site.googleRating.value,
          reviewCount: site.googleRating.count,
          bestRating: site.googleRating.best,
          worstRating: 1,
        },
        contactPoint: {
          "@type": "ContactPoint",
          telephone: site.phone,
          contactType: "customer service",
          email: site.email,
          areaServed: "ES",
          availableLanguage: ["Spanish", "English", "French"],
        },
        founder: { "@id": `${site.url}/#ana` },
        sameAs: site.sameAs,
        potentialAction: {
          "@type": "ReserveAction",
          name: t.common.book,
          target: site.calendlyUrl,
        },
        subOrganization: {
          "@type": "OnlineStore",
          "@id": `${site.url}/tienda#shop`,
          name:
            locale === "en"
              ? "Many Makeups REMY clip-in extensions shop"
              : locale === "fr"
                ? "Boutique d’extensions à clips REMY Many Makeups"
                : "Tienda de extensiones de clip REMY Many Makeups",
          description:
            locale === "en"
              ? "Buy 100% natural REMY clip-in hair extensions online. Ships across Spain, free over €100."
              : locale === "fr"
                ? "Achetez en ligne des extensions à clips 100 % naturelles REMY. Livraison en Espagne, offerte dès 100 €."
                : "Compra online extensiones de clip 100 % naturales REMY. Envío a toda España, gratis desde 100 €.",
          url: `${site.url}${localePath(locale, "/tienda")}`,
          parentOrganization: { "@id": `${site.url}/#salon` },
          image: `${site.url}/shop/carta.jpg`,
          currenciesAccepted: "EUR",
          paymentAccepted: "Credit Card, Debit Card",
          hasMerchantReturnPolicy: merchantReturnPolicy(locale),
        },
        hasOfferCatalog: {
          "@type": "OfferCatalog",
          name: "Atelier Many Makeups",
          itemListElement: services.map((service) => ({
            "@type": "Offer",
            itemOffered: {
              "@type": "Service",
              name: t.pages[service.slug].navTitle,
              url: `${site.url}${localePath(locale, service.href)}`,
              description: t.pages[service.slug].lead,
            },
          })),
        },
      },
      {
        "@type": "Person",
        "@id": `${site.url}/#ana`,
        name: site.founder,
        jobTitle:
          locale === "en"
            ? "Makeup artist and stylist"
            : locale === "fr"
              ? "Maquilleuse et styliste"
              : "Esteticista y estilista",
        worksFor: { "@id": `${site.url}/#salon` },
        url: site.url,
        image: `${site.url}/photos/ana/corporativa.jpg`,
        knowsLanguage: ["es", "en", "fr"],
        sameAs: site.sameAs,
        homeLocation: {
          "@type": "Place",
          address: {
            "@type": "PostalAddress",
            addressLocality: site.city,
            addressRegion: site.region,
            addressCountry: site.country,
          },
        },
      },
      {
        "@type": "WebSite",
        "@id": `${site.url}/#website`,
        url: site.url,
        name: site.name,
        alternateName: site.legalName,
        inLanguage: ["es", "en", "fr"],
        publisher: { "@id": `${site.url}/#salon` },
        potentialAction: {
          "@type": "ReadAction",
          target: `${site.url}/`,
        },
      },
      {
        "@type": "Organization",
        "@id": `${site.url}/#organization`,
        name: site.legalName,
        url: site.url,
        logo: `${site.url}${site.logo}`,
        email: site.email,
        telephone: site.phone,
        sameAs: site.sameAs,
        founder: { "@id": `${site.url}/#ana` },
        hasMerchantReturnPolicy: merchantReturnPolicy(locale),
      },
    ],
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(graph) }}
    />
  );
}
