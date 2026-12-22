import { useEffect } from "react";

type SeoProps = {
  title: string;
  description: string;
  path: string;
  structuredData?: Record<string, unknown>;
  indexable?: boolean;
};

const SITE_URL = "https://zentrixopportunities.com";

export default function Seo({ title, description, path, structuredData, indexable = true }: SeoProps) {
  useEffect(() => {
    const canonicalUrl = new URL(path, SITE_URL).toString();
    document.title = title;

    const setMeta = (selector: string, attribute: string, value: string) => {
      let element = document.head.querySelector<HTMLMetaElement>(selector);
      if (!element) {
        element = document.createElement("meta");
        const [key, expected] = selector.match(/\[(name|property)="([^"]+)"\]/)?.slice(1) ?? [];
        if (key && expected) element.setAttribute(key, expected);
        document.head.appendChild(element);
      }
      element.setAttribute(attribute, value);
    };

    setMeta('meta[name="description"]', "content", description);
    setMeta('meta[name="robots"]', "content", indexable ? "index,follow,max-image-preview:large" : "noindex,nofollow");
    setMeta('meta[property="og:type"]', "content", "website");
    setMeta('meta[property="og:title"]', "content", title);
    setMeta('meta[property="og:description"]', "content", description);
    setMeta('meta[property="og:url"]', "content", canonicalUrl);
    setMeta('meta[name="twitter:card"]', "content", "summary_large_image");
    setMeta('meta[name="twitter:title"]', "content", title);
    setMeta('meta[name="twitter:description"]', "content", description);

    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.appendChild(canonical);
    }
    canonical.href = canonicalUrl;

    let schema = document.head.querySelector<HTMLScriptElement>('script[data-zentrix-seo]');
    if (structuredData) {
      if (!schema) {
        schema = document.createElement("script");
        schema.type = "application/ld+json";
        schema.dataset.zentrixSeo = "true";
        document.head.appendChild(schema);
      }
      schema.textContent = JSON.stringify(structuredData);
    } else if (schema) {
      schema.remove();
    }

    return () => {
      if (schema?.isConnected) schema.remove();
    };
  }, [title, description, path, structuredData, indexable]);

  return null;
}
