import { getLocale, localePath } from "@/lib/i18n";
import { site } from "@/lib/site";

type Crumb = { name: string; path?: string };

export async function BreadcrumbJsonLd({ items }: { items: Crumb[] }) {
  const locale = await getLocale();
  const data = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      ...(item.path
        ? { item: `${site.url}${localePath(locale, item.path)}` }
        : {}),
    })),
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }}
    />
  );
}
