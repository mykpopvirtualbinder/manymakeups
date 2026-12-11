import { BreadcrumbJsonLd } from "@/app/components/BreadcrumbJsonLd";
import { getLocale, getMessages, localePath } from "@/lib/i18n";
import { site } from "@/lib/site";

export async function ServiceJsonLd({
  path,
  name,
  description,
}: {
  path: string;
  name: string;
  description: string;
}) {
  const locale = await getLocale();
  const t = getMessages(locale);
  const data = {
    "@context": "https://schema.org",
    "@type": "Service",
    "@id": `${site.url}${localePath(locale, path)}#service`,
    name,
    description,
    url: `${site.url}${localePath(locale, path)}`,
    inLanguage: locale,
    provider: { "@id": `${site.url}/#salon` },
    areaServed: [
      { "@type": "City", name: site.city },
      { "@type": "AdministrativeArea", name: site.region },
      { "@type": "AdministrativeArea", name: site.autonomousCommunity },
    ],
    brand: { "@id": `${site.url}/#salon` },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }}
      />
      <BreadcrumbJsonLd
        items={[
          { name: site.name, path: "/" },
          { name: t.nav.atelier, path: "/" },
          { name },
        ]}
      />
    </>
  );
}
